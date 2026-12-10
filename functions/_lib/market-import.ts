import type { D1Database } from "@cloudflare/workers-types";
import type { CatalogIndex } from "./catalog.ts";
import { validateConsignment } from "../../src/lib/consignment.ts";
import { ensureConsignmentSchema } from "./consignment-schema.ts";
import { consignmentPeriodChanged } from "./consignments.ts";
import { sha256Hex } from "./crypto.ts";
import { writeSubmissions } from "./db.ts";
import { HttpError } from "./http.ts";
import { identityKey, type MarketSubmission } from "./merge.ts";
import { cropPeriod, shopPeriod } from "./period.ts";
import { LIMITS, normalizeProfile, validateCropEntries, validateShopItems } from "./validate.ts";
import type { MarketChannel } from "./types.ts";

export const MAX_IMPORT_BYTES = 1_800_000;
export const MAX_IMPORT_POSTS = 2000;
const FRESHNESS_MS = 15 * 60_000;

type ImportChannel = MarketChannel | "consignments";

interface ImportRequest {
  channel: ImportChannel;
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
  if ((body?.channel !== "crops" && body?.channel !== "shop" && body?.channel !== "consignments") || !Array.isArray(body.posts) ||
      !Number.isSafeInteger(body.capturedAt) || body.capturedAt < 0) throw invalid();
  if (body.posts.length > MAX_IMPORT_POSTS) {
    throw new HttpError(400, "TOO_MANY_POSTS", `一次最多同步 ${MAX_IMPORT_POSTS} 份发布`);
  }
  const channel: ImportChannel = body.channel;
  const capturedAt: number = body.capturedAt;
  const getPeriod = channel === "crops" ? cropPeriod : shopPeriod;
  now ??= Date.now();
  const { period } = getPeriod(now);
  if (capturedAt < now - FRESHNESS_MS || capturedAt > now || getPeriod(capturedAt).period !== period) {
    throw new HttpError(409, "EXPIRED_IMPORT", "同步期间频道已切换周期或请求已过期，请重试");
  }
  return { channel, capturedAt, posts: body.posts, period };
}

function readImportedPost(input: unknown, { channel, period, capturedAt }: ImportRequest) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const body = input as Record<string, unknown>;
  const at = body.at;
  const getPeriod = channel === "crops" ? cropPeriod : shopPeriod;
  if (typeof at !== "number" || !Number.isSafeInteger(at) || at < 0 || at > capturedAt || getPeriod(at).period !== period) return null;
  const normalized = normalizeProfile(body.profile);
  if (!normalized.ok) return null;
  const profile = normalized.value;
  profile.nick = profile.nick ? `+${Array.from(profile.nick).slice(0, LIMITS.nickMax - 1).join("")}` : "神秘友友";
  return { body, at, profile };
}

export async function saveConsignmentImport(db: D1Database, request: ImportRequest, now = Date.now()) {
  const period = shopPeriod(now);
  if (request.channel !== "consignments" || request.period !== period.period) throw consignmentPeriodChanged();
  const counts = { inserted: 0, merged: 0, skipped: 0, invalid: 0 };
  const valid = request.posts.flatMap((input) => {
    const post = readImportedPost(input, request);
    const sourceId = post?.body.sourceId;
    if (!post || typeof sourceId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sourceId)) return [];
    const entry = validateConsignment(post.body.entry);
    return entry.ok ? [{ sourceId, at: post.at, profile: post.profile, entry: entry.value }] : [];
  });
  counts.invalid = request.posts.length - valid.length;
  if (!valid.length) return counts;

  await ensureConsignmentSchema(db);
  const resetAt = Date.parse(period.resetAt);
  const rows = await Promise.all(valid.map(async ({ sourceId, at, profile, entry }) => {
    const hash = await sha256Hex(`consignment-sync:${period.period}:${sourceId}`);
    const bytes = hash.slice(0, 24).match(/../g)!;
    const id = btoa(String.fromCharCode(...bytes.map((byte) => Number.parseInt(byte, 16)))).replaceAll("+", "-").replaceAll("/", "_");
    return { id, at, ...profile, identity: identityKey(profile), entry };
  }));
  // 每条来源记录只有一个稳定 ID，重试不会新增报价。每个 SQL 参数只装一小批 JSON。
  const inserts = [];
  for (let offset = 0; offset < rows.length; offset += 100) {
    inserts.push(db.prepare(`
      INSERT INTO market_consignments (id, period, identity, nick, star_code, uid, entry, edit_key_hash, created_at, updated_at)
      SELECT value ->> '$.id', ?, value ->> '$.identity', value ->> '$.nick', value ->> '$.starCode', value ->> '$.uid',
        value -> '$.entry', 'sync', value ->> '$.at', value ->> '$.at'
      FROM json_each(?) WHERE unixepoch() * 1000 < ? ON CONFLICT(id) DO NOTHING
    `).bind(period.period, JSON.stringify(rows.slice(offset, offset + 100)), resetAt));
  }
  const [clock, , ...results] = await db.batch([
    db.prepare("SELECT unixepoch() * 1000 < ? AS open").bind(resetAt),
    db.prepare("DELETE FROM market_consignments WHERE period < ?").bind(period.period),
    ...inserts,
  ]);
  if (!(clock.results[0] as { open: number } | undefined)?.open) throw consignmentPeriodChanged();
  counts.inserted = results.reduce((sum, result) => sum + result.meta.changes, 0);
  counts.skipped = rows.length - counts.inserted;
  return counts;
}

export async function saveImport(db: D1Database, request: ImportRequest, catalog: CatalogIndex, now = Date.now()) {
  const { channel, period, posts } = request;
  if (channel === "consignments") return saveConsignmentImport(db, request, now);
  const submissions = posts.map((input): MarketSubmission | null => {
    const post = readImportedPost(input, request);
    if (!post) return null;
    const { body, at, profile } = post;
    if (channel === "crops") {
      const entries = validateCropEntries(body.entries, catalog);
      return entries.ok ? { profile, at, items: entries.value.map(({ cropId, price }) => ({ catalogId: cropId, price })) } : null;
    }
    const items = validateShopItems(body.items, catalog);
    return items.ok ? { profile, at, items: items.value.map(({ itemId, inside }) => ({ catalogId: itemId, inside })) } : null;
  });
  const result = await writeSubmissions(db, channel, period, submissions, "batch");
  if ("conflicts" in result) throw new Error("批量合并出现非预期价格冲突");
  return result.counts;
}
