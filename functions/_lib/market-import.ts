import type { D1Database } from "@cloudflare/workers-types";
import type { CatalogIndex } from "./catalog.ts";
import { writeSubmissions } from "./db.ts";
import { HttpError } from "./http.ts";
import type { MarketSubmission } from "./merge.ts";
import { cropPeriod, shopPeriod } from "./period.ts";
import { normalizeProfile, validateCropEntries, validateShopItems } from "./validate.ts";
import type { MarketChannel } from "./types.ts";

export const MAX_IMPORT_BYTES = 1_800_000;
export const MAX_IMPORT_POSTS = 2000;
const FRESHNESS_MS = 15 * 60_000;

interface ImportRequest {
  channel: MarketChannel;
  capturedAt: number;
  posts: unknown[];
  period: string;
}

/** 整批校验抓取时间；发布时间由后续逐条校验，不受抓取时效限制。 */
export async function readImport(request: Request, now?: number): Promise<ImportRequest> {
  const tooLarge = () => new HttpError(413, "IMPORT_TOO_LARGE", "单个频道的数据超过同步接口的大小上限");
  const invalid = () => new HttpError(400, "INVALID_IMPORT", "同步请求格式有误");
  if (Number(request.headers.get("content-length")) > MAX_IMPORT_BYTES) throw tooLarge();
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw tooLarge();
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw invalid();
  }
  if ((body?.channel !== "crops" && body?.channel !== "shop") || !Array.isArray(body.posts) ||
      !Number.isSafeInteger(body.capturedAt) || body.capturedAt < 0) throw invalid();
  if (body.posts.length > MAX_IMPORT_POSTS) {
    throw new HttpError(400, "TOO_MANY_POSTS", `一次最多同步 ${MAX_IMPORT_POSTS} 份发布`);
  }
  const channel: MarketChannel = body.channel;
  const capturedAt: number = body.capturedAt;
  const getPeriod = channel === "crops" ? cropPeriod : shopPeriod;
  now ??= Date.now();
  const { period } = getPeriod(now);
  if (capturedAt < now - FRESHNESS_MS || capturedAt > now || getPeriod(capturedAt).period !== period) {
    throw new HttpError(409, "EXPIRED_IMPORT", "同步期间频道已切换周期或请求已过期，请重试");
  }
  return { channel, capturedAt, posts: body.posts, period };
}

export async function saveImport(db: D1Database, request: ImportRequest, catalog: CatalogIndex, now = Date.now()) {
  const { channel, period, posts } = request;
  const getPeriod = channel === "crops" ? cropPeriod : shopPeriod;
  const submissions = posts.map((input): MarketSubmission | null => {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const body = input as Record<string, unknown>;
    const at = body.at;
    if (typeof at !== "number" || !Number.isSafeInteger(at) || at < 0 || at > now || getPeriod(at).period !== period) return null;
    const profile = normalizeProfile(body.profile);
    if (!profile.ok) return null;
    if (channel === "crops") {
      const entries = validateCropEntries(body.entries, catalog);
      return entries.ok ? { profile: profile.value, at, items: entries.value.map(({ cropId, price }) => ({ catalogId: cropId, price })) } : null;
    }
    const items = validateShopItems(body.items, catalog);
    return items.ok ? { profile: profile.value, at, items: items.value.map(({ itemId, inside }) => ({ catalogId: itemId, inside })) } : null;
  });
  const result = await writeSubmissions(db, channel, period, submissions, "batch");
  if ("conflicts" in result) throw new Error("批量合并出现非预期价格冲突");
  return result.counts;
}
