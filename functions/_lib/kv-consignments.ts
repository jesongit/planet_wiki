import { D1Market, type MarketStore } from './market-d1.ts';
import type { ConsignmentInput } from "../../src/lib/consignment.ts";
import { consignmentPeriodChanged, isConsignmentId, type ConsignmentGroupKey, type ConsignmentQuoteCursor, type ConsignmentListing as Listing } from "./consignments.ts";
import type { requireConsignmentOwner } from "./consignment-request.ts";
import { randomId, sha256Hex } from "./crypto.ts";
import { HttpError, notFound } from "./http.ts";
import { playerPrefix, readPlayerValues, readSnapshot } from "./market-kv.ts";
import { identityKey } from "./merge.ts";
import type { MarketContext, PeriodInfo, Publisher } from "./types.ts";
import { marketView } from './market-edge.ts';

type Listings = Listing[];
type Owner = ReturnType<typeof requireConsignmentOwner>;
type Stored = { listing: Listing; hash: string };
type Change = { rows: Stored[] } | { withdrawn: string };

const soldPrefix = (period: string) => `market:consignments:sold-out:${period}:`;
const expiration = (period: PeriodInfo) => Math.ceil(Date.parse(period.resetAt) / 1000) + 300;
function checkPeriod(period: PeriodInfo) {
  if (Date.now() >= Date.parse(period.resetAt)) throw consignmentPeriodChanged();
}

// 一批发布只写一个键。编辑追加新版本，下架使用独立标记，避免同秒改写同键或修改同批其他报价。
async function append(kv: MarketStore, period: PeriodInfo, batch: string, change: Change) {
  const text = JSON.stringify(change);
  const metadata = new TextEncoder().encode(text).byteLength <= 960 ? change : undefined;
  checkPeriod(period);
  const id = `${batch}:${randomId()}`;
  const prefix = playerPrefix('consignments', period.period);
  if (kv instanceof D1Market) await kv.append(prefix, id, text, expiration(period) * 1000);
  else await kv.put(prefix + id, text, { expiration: expiration(period), metadata });
  checkPeriod(period);
}

async function players(kv: MarketStore, period: string, id?: string) {
  const batch = id ? `${id.slice(0, 15)}:` : '';
  const rows = new Map<string, Stored>();
  const withdrawn = new Set<string>();
  for (const change of await readPlayerValues<Change>(kv, 'consignments', period, batch)) {
    if ("withdrawn" in change) withdrawn.add(change.withdrawn);
    else for (const row of change.rows) {
      const listing = row.listing;
      if (listing.period !== period || (id && listing.id !== id)) continue;
      const old = rows.get(listing.id);
      if (!old || listing.updatedAt >= old.listing.updatedAt) rows.set(listing.id, row);
    }
  }
  for (const key of withdrawn) rows.delete(key);
  return { rows, withdrawn };
}

export async function publishKVConsignments(kv: MarketStore, period: PeriodInfo, profile: Publisher, entries: ConsignmentInput[], now: number) {
  const batch = randomId().slice(0, 15);
  const listings = entries.map((entry, index) => ({
    id: batch + index.toString(36), period: period.period, profile, entry, createdAt: now, updatedAt: now, editToken: randomId(24),
  }));
  const rows = await Promise.all(listings.map(async ({ editToken, ...listing }) => ({ listing, hash: await sha256Hex(editToken) })));
  await append(kv, period, batch, { rows });
  return listings;
}

async function owned(kv: MarketStore, period: PeriodInfo, owner: Owner) {
  const row = (await players(kv, period.period, owner.id)).rows.get(owner.id);
  checkPeriod(period);
  if (!row || identityKey(row.listing.profile) !== identityKey(owner.profile) || row.hash !== await sha256Hex(owner.editToken)) {
    throw notFound("找不到可修改的寄售信息，可能已下架、刷新或缺少管理凭据");
  }
  return row;
}

export async function editKVConsignment(kv: MarketStore, period: PeriodInfo, owner: Owner, entry: ConsignmentInput, now: number) {
  const row = await owned(kv, period, owner);
  const listing = { ...row.listing, profile: owner.profile, entry, updatedAt: Math.max(row.listing.updatedAt + 1, now) };
  await append(kv, period, owner.id.slice(0, 15), { rows: [{ listing, hash: row.hash }] });
  return listing;
}

export async function withdrawKVConsignment(kv: MarketStore, period: PeriodInfo, owner: Owner) {
  await owned(kv, period, owner);
  await append(kv, period, owner.id.slice(0, 15), { withdrawn: owner.id });
}

async function soldOut(kv: MarketStore, period: string) {
  const prefix = soldPrefix(period);
  const ids = new Set<string>();
  if (kv instanceof D1Market) {
    for (const id of (await kv.events(prefix)).keys()) ids.add(id);
    const legacy = await kv.legacyPlayers('consignments', period);
    if (!legacy) return ids;
    kv = legacy;
  }
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix, cursor });
    for (const key of page.keys) {
      const id = key.name.slice(prefix.length);
      if (isConsignmentId(id)) ids.add(id);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return ids;
}

// 同一世界的多个售罄通知共享本期数据，避免每个格子都重读整份 D1 事件。
export async function worldSales(kv: MarketStore, period: PeriodInfo, uid: string) {
  const [{ rows }, sold] = await Promise.all([players(kv, period.period), soldOut(kv, period.period)]);
  return async (id: string) => {
    checkPeriod(period);
    if (rows.get(id)?.listing.profile.uid !== uid) throw notFound();
    if (!sold.has(id)) {
      await writeSold(kv, period, id);
      sold.add(id);
    }
    checkPeriod(period);
  };
}

async function writeSold(kv: MarketStore, period: PeriodInfo, id: string) {
  checkPeriod(period);
  const key = soldPrefix(period.period) + id;
  if (kv instanceof D1Market) await kv.append(soldPrefix(period.period), id, '1', expiration(period) * 1000);
  else await kv.put(key, "1", { expiration: expiration(period) }).catch(async error => {
    if (await kv.get(key) !== "1") throw error;
  });
}

export async function markKVSoldOut(kv: MarketStore, period: PeriodInfo, id: string) {
  const key = soldPrefix(period.period) + id;
  try {
    if (kv instanceof D1Market ? !(await soldOut(kv, period.period)).has(id) : await kv.get(key) === null) {
      const exists = (await players(kv, period.period, id)).rows.has(id) ||
        (await readSnapshot<Listings>(kv, "consignments", period.period))?.some(row => row.period === period.period && row.id === id);
      if (exists) await writeSold(kv, period, id);
    }
  } catch {
    checkPeriod(period);
    throw new HttpError(503, "SOLD_OUT_UNAVAILABLE", "售罄标记暂时不可用，请稍后再试");
  }
  checkPeriod(period);
}

function latest(a: Pick<Listing, "updatedAt" | "id">, b: Pick<Listing, "updatedAt" | "id">) {
  return b.updatedAt - a.updatedAt || (a.id > b.id ? -1 : a.id < b.id ? 1 : 0);
}

// 快照和玩家事件都按公开字段重新组装，避免旧数据中的管理凭据进入共享缓存。
const entryFields = ['itemId', 'quantityMin', 'quantityMax', 'priceMin', 'priceMax', 'stars', 'size', 'sizeTag',
  'shiny', 'xianyuPrice', 'xianyuUrl'] as const;

function pick<T extends object, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> {
  const result = {} as Pick<T, K>;
  for (const key of keys) if (Object.hasOwn(source, key)) result[key] = source[key];
  return result;
}

function publicListing({ id, period, profile, entry, createdAt, updatedAt }: Listing): Listing {
  return { id, period, createdAt, updatedAt, profile: pick(profile, ['nick', 'uid', 'starCode']), entry: pick(entry, entryFields) };
}

async function publicListings(kv: MarketStore, period: string) {
  const [snapshot, local, hidden] = await Promise.all([
    readSnapshot<Listings>(kv, "consignments", period), players(kv, period), soldOut(kv, period),
  ]);
  for (const id of local.withdrawn) hidden.add(id);
  const byId = new Map<string, Listing>();
  for (const listing of snapshot ?? []) {
    if (listing.period === period && !hidden.has(listing.id)) byId.set(listing.id, publicListing(listing));
  }
  for (const [id, row] of local.rows) if (!hidden.has(id)) byId.set(id, publicListing(row.listing));
  return Array.from(byId.values()).sort(latest);
}

export function kvAllConsignments(kv: MarketStore, period: string, ctx?: MarketContext) {
  return marketView(ctx, 'consignments', period, () => publicListings(kv, period));
}

export async function kvConsignmentView(kv: MarketStore, period: string, ctx?: MarketContext) {
  const listings = await kvAllConsignments(kv, period, ctx);
  const buckets = new Map<string, Listings>();
  for (const listing of listings) {
    const { itemId, sizeTag, shiny } = listing.entry;
    const key = `${itemId}:${sizeTag ?? ""}:${Number(shiny)}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(listing);
    buckets.set(key, bucket);
  }
  const sizeOrder = (entry: ConsignmentInput) => entry.sizeTag === "max" ? 2 : entry.sizeTag === "min" ? 1 : 0;
  const groups = [...buckets.values()].sort(([a], [b]) => b.updatedAt - a.updatedAt || a.entry.itemId - b.entry.itemId ||
    sizeOrder(a.entry) - sizeOrder(b.entry) || Number(a.entry.shiny) - Number(b.entry.shiny)).map(rows => {
    const { itemId, sizeTag, shiny } = rows[0].entry;
    return { itemId, sizeTag, shiny, count: rows.length };
  });
  function quotes(requested: readonly ConsignmentGroupKey[], cursor: ConsignmentQuoteCursor | null) {
    const limit = cursor ? 15 : 5;
    return requested.map(({ key }) => {
      const rows = (buckets.get(key) ?? []).filter(row => !cursor || row.entry.priceMin > cursor.price ||
        (row.entry.priceMin === cursor.price && latest(row, cursor) > 0));
      rows.sort((a, b) => a.entry.priceMin - b.entry.priceMin || latest(a, b));
      let nextCursor: string | null = null;
      if (rows.length > limit) {
        const { id, updatedAt, entry } = rows[limit - 1];
        nextCursor = btoa(JSON.stringify({ period, key, price: entry.priceMin, updatedAt, id }))
          .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
      }
      return { key, listings: rows.slice(0, limit), nextCursor };
    });
  }
  return { groups, quotes, listings: listings.slice(0, 200) };
}
