import { marketData } from './site-data.ts';
import type { ConsignmentItem, validateConsignment } from "../../src/lib/consignment.ts";
import { consignmentPeriodChanged, isConsignmentId, type ConsignmentGroupKey, type ConsignmentQuoteCursor } from "./consignments.ts";
import { badRequest, HttpError, notFound, readJsonBody } from "./http.ts";
import { shopPeriod } from "./period.ts";
import { pathParam } from "./pipeline.ts";
import type { MarketContext } from "./types.ts";
import { normalizeProfile } from "./validate.ts";

const MAX_QUOTE_GROUPS = 20;
const PERIOD_KEY = /^\d{4}-\d{2}-\d{2}$/;

type ConsignmentView =
  | { view: "listings" | "all" | "index" }
  | { view: "quotes"; groups: ConsignmentGroupKey[]; period: string | null; cursor: ConsignmentQuoteCursor | null };

function parseQuoteCursor(value: string, key: string): ConsignmentQuoteCursor {
  if (/^[A-Za-z0-9_-]{1,256}$/.test(value)) {
    let data: unknown;
    try {
      data = JSON.parse(atob(value.replaceAll("-", "+").replaceAll("_", "/")));
    } catch {
      // 统一返回下方的参数错误。
    }
    if (data && typeof data === "object") {
      const { period, key: dataKey, price, updatedAt, id } = data as Record<string, unknown>;
      if (typeof period === "string" && PERIOD_KEY.test(period) && dataKey === key &&
          typeof price === "number" && Number.isSafeInteger(price) && price >= 0 &&
          typeof updatedAt === "number" && Number.isSafeInteger(updatedAt) && updatedAt >= 0 &&
          typeof id === "string" && isConsignmentId(id)) {
        return { period, key, price, updatedAt, id };
      }
    }
  }
  throw new HttpError(400, "INVALID_FIELD", "寄售分页游标无效，请刷新后重试", "cursor");
}

export function readConsignmentView(params: URLSearchParams): ConsignmentView {
  const view = params.get("view");
  if (view === null) return { view: "listings" };
  if (view === "index" || view === "all") return { view };
  if (view !== "quotes") throw new HttpError(400, "INVALID_FIELD", "寄售列表视图无效", "view");

  const rawGroups = params.get("groups");
  if (!rawGroups || rawGroups.length > MAX_QUOTE_GROUPS * 24) {
    throw new HttpError(400, "INVALID_FIELD", "寄售分组参数无效", "groups");
  }
  const keys = rawGroups.split(",");
  if (keys.length > MAX_QUOTE_GROUPS || new Set(keys).size !== keys.length) {
    throw new HttpError(400, "INVALID_FIELD", `每次可查询至多 ${MAX_QUOTE_GROUPS} 个不同的寄售分组`, "groups");
  }
  const groups = keys.map((key): ConsignmentGroupKey => {
    const match = /^([1-9]\d{0,15}):(min|max|):([01])$/.exec(key);
    const itemId = Number(match?.[1]);
    if (!match || !Number.isSafeInteger(itemId)) {
      throw new HttpError(400, "INVALID_FIELD", "寄售分组参数无效", "groups");
    }
    return { key, itemId, sizeTag: match[2] as ConsignmentGroupKey["sizeTag"], shiny: match[3] === "1" ? 1 : 0 };
  });

  const period = params.get("period");
  if (period !== null && !PERIOD_KEY.test(period)) {
    throw new HttpError(400, "INVALID_FIELD", "寄售周期参数无效", "period");
  }
  const rawCursor = params.get("cursor");
  if (rawCursor !== null && groups.length !== 1) {
    throw new HttpError(400, "INVALID_FIELD", "继续分页时只能查询一个寄售分组", "cursor");
  }
  const cursor = rawCursor === null ? null : parseQuoteCursor(rawCursor, groups[0].key);
  return { view, groups, period, cursor };
}

export function requireConsignmentProfile(input: unknown) {
  const profile = normalizeProfile(input);
  if (!profile.ok) throw badRequest(profile.error);
  return profile.value;
}

export async function readConsignmentBody(request: Request): Promise<Record<string, unknown>> {
  const input = await readJsonBody(request);
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HttpError(400, "INVALID_BODY", "寄售请求格式不正确");
  }
  return input as Record<string, unknown>;
}

function validateEntry(validate: typeof validateConsignment, input: unknown, field: string) {
  const entry = validate(input);
  if (!entry.ok) throw new HttpError(400, "INVALID_FIELD", entry.error, entry.field ? `${field}.${entry.field}` : field);
  return entry.value;
}

export async function consignmentLookup(ctx?: MarketContext) {
  const directory = await marketData(ctx?.env.KV, 'consignment').catch(() => {
    throw new HttpError(503, 'CATALOG_UNAVAILABLE', '寄售目录暂时不可用');
  });
  if (!directory) return (await import('../../src/lib/consignment.ts')).getConsignmentItem;
  const items = new Map<number, ConsignmentItem>(directory.items.map((item: ConsignmentItem) => [item.id, item]));
  return (id: number) => items.get(id);
}

export async function requireConsignmentEntry(input: unknown, field: string, ctx?: MarketContext) {
  const { validateConsignment } = await import("../../src/lib/consignment.ts");
  const lookup = await consignmentLookup(ctx);
  return validateEntry(value => validateConsignment(value, lookup), input, field);
}

export async function requireConsignmentEntries(input: unknown, ctx?: MarketContext, worldLookup?: Awaited<ReturnType<typeof consignmentLookup>>) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 30) {
    throw new HttpError(400, "INVALID_FIELD", "每次请提交 1–30 条寄售信息", "entries");
  }
  const { validateConsignment } = await import("../../src/lib/consignment.ts");
  const lookup = worldLookup ?? await consignmentLookup(ctx);
  const source = worldLookup ? "world" : "manual";
  return input.map((entry, index) => validateEntry(value => validateConsignment(value, lookup, source), entry, `entries[${index}]`));
}

export function currentConsignmentPeriod(input: unknown, now: number) {
  const period = shopPeriod(now);
  if (input !== undefined && input !== period.period) throw consignmentPeriodChanged();
  return period;
}

export function requireConsignmentId(ctx: MarketContext): string {
  const id = pathParam(ctx, "id");
  if (!isConsignmentId(id)) throw notFound("找不到这条寄售信息");
  return id;
}

export function requireConsignmentOwner(ctx: MarketContext, body: Record<string, unknown>) {
  const id = requireConsignmentId(ctx);
  const profile = requireConsignmentProfile(body.profile);
  const { editToken } = body;
  if (typeof editToken !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(editToken)) {
    throw new HttpError(400, "INVALID_FIELD", "缺少有效的寄售管理凭据", "editToken");
  }
  return { id, profile, editToken };
}
