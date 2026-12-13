import type { D1Database, KVNamespace } from "@cloudflare/workers-types";
import { consignmentPeriodChanged, deleteSoldOutConsignments, hasCurrentConsignment, isConsignmentId } from "./consignments.ts";
import { HttpError } from "./http.ts";
import type { MarketContext, PeriodInfo } from "./types.ts";

const FLUSH_THRESHOLD = 50;
const READ_RETRY_INTERVAL_MS = 30_000;
const EXPIRATION_GRACE_SECONDS = 300;
const lastReadFlush = new WeakMap<D1Database, { period: string; startedAt: number }>();

function markPrefix(period: string): string {
  return `market:consignments:sold-out:${period}:`;
}

export function soldOutUnavailable(): HttpError {
  return new HttpError(503, "SOLD_OUT_UNAVAILABLE", "售罄标记暂时不可用，请稍后再试");
}

// 同一实例的分组、预览、翻页只枚举一次。仅复用已完成的结果，不跨请求共享 KV I/O。
const MARK_CACHE_MS = 5_000;
const marks = new WeakMap<KVNamespace, { period: string; ids: Set<string>; startedAt: number }>();

async function listSoldOutIds(kv: KVNamespace, period: string): Promise<Set<string>> {
  const startedAt = Date.now();
  const cached = marks.get(kv);
  if (cached?.period === period && startedAt - cached.startedAt < MARK_CACHE_MS) return cached.ids;
  const ids = new Set<string>();
  const prefix = markPrefix(period);
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix, cursor });
    for (const key of page.keys) {
      const id = key.name.slice(prefix.length);
      if (isConsignmentId(id)) ids.add(id);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  // 标记在本期只增不减。合并并发写入，避免 KV 传播期间售罄报价重新出现。
  const latest = marks.get(kv);
  if (latest?.period === period) {
    for (const id of ids) latest.ids.add(id);
    latest.startedAt = Math.max(latest.startedAt, startedAt);
    return latest.ids;
  }
  marks.set(kv, { period, ids, startedAt });
  return ids;
}

export async function readSoldOutIds(kv: KVNamespace | undefined, period: string): Promise<Set<string>> {
  if (kv) {
    try {
      return new Set(await listSoldOutIds(kv, period));
    } catch (error) {
      console.warn("[market] failed to read consignment sold-out markers", error);
    }
  }
  return new Set();
}

function assertPeriodOpen(resetAt: number): void {
  if (Date.now() >= resetAt) throw consignmentPeriodChanged();
}

async function putMark(kv: KVNamespace, key: string, resetAt: number): Promise<void> {
  try {
    await kv.put(key, "1", { expiration: Math.ceil(resetAt / 1000) + EXPIRATION_GRACE_SECONDS });
  } catch (error) {
    // 两个节点看到相同的未标记状态时，KV 可能拒绝一秒内的第二次同键写入。
    if (await kv.get(key).catch(() => null) === "1") return;
    throw error;
  }
}

async function flush(db: D1Database, period: PeriodInfo, ids: ReadonlySet<string>): Promise<void> {
  if (ids.size < FLUSH_THRESHOLD || Date.now() >= Date.parse(period.resetAt)) return;
  try {
    await deleteSoldOutConsignments(db, period, ids, FLUSH_THRESHOLD);
    // 保留标记至到期，让与删除并发的列表请求也能继续过滤；后续清理按 D1 存活行计数。
  } catch (error) {
    console.warn("[market] failed to flush consignment sold-out markers", error);
  }
}

export function retrySoldOutFlush(ctx: MarketContext, db: D1Database, period: PeriodInfo, ids: ReadonlySet<string>): void {
  if (ids.size < FLUSH_THRESHOLD) return;
  const now = Date.now();
  const last = lastReadFlush.get(db);
  if (last?.period === period.period && now - last.startedAt < READ_RETRY_INTERVAL_MS) return;
  // 最后一次点击可能尚未看到其他节点的标记，列表在传播后也能触发清理。
  lastReadFlush.set(db, { period: period.period, startedAt: now });
  ctx.waitUntil(flush(db, period, ids));
}

export async function markConsignmentSoldOut(db: D1Database, kv: KVNamespace, period: PeriodInfo, id: string): Promise<void> {
  const ids = await listSoldOutIds(kv, period.period).catch((error) => {
    console.warn("[market] failed to read consignment sold-out markers", error);
    throw soldOutUnavailable();
  });
  const resetAt = Date.parse(period.resetAt);
  assertPeriodOpen(resetAt);
  if (!ids.has(id) && await hasCurrentConsignment(db, id, period)) {
    assertPeriodOpen(resetAt);
    await putMark(kv, `${markPrefix(period.period)}${id}`, resetAt).catch((error) => {
      console.warn("[market] failed to write consignment sold-out marker", error);
      throw soldOutUnavailable();
    });
    ids.add(id);
  }
  assertPeriodOpen(resetAt);
  await flush(db, period, ids);
}
