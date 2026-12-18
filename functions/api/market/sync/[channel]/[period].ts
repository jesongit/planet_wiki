import type { MarketContext } from '../../../../_lib/types.ts';
import { cropPeriod, shopPeriod } from '../../../../_lib/period.ts';
import { clearMarketView } from '../../../../_lib/market-edge.ts';
import { saveSnapshot } from '../../../../_lib/market-d1.ts';
import { getConsignmentItem, getConsignmentPriceRange, getConsignmentSizeTag, validateConsignment } from '../../../../../src/lib/consignment.ts';

const MAX_BYTES = 25 * 1024 * 1024;
const keyPattern = /^mkt_sync_[A-Za-z0-9_-]{43}$/;

function authorized(header: string | null, key: string) {
  if (!header?.startsWith('Bearer ')) return false;
  const token = header.slice(7);
  if (!keyPattern.test(token)) return false;
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?(a: Uint8Array, b: Uint8Array): boolean };
  if (subtle.timingSafeEqual) {
    const encoder = new TextEncoder();
    return subtle.timingSafeEqual(encoder.encode(key), encoder.encode(token));
  }
  // Node WebCrypto 没有 Workers 的扩展方法。两端固定长度 ASCII，逐字比较不提前退出。
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

function fields(value: unknown, ...keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}

function integer(value: unknown, min = 1): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

function profile(p: unknown) {
  return fields(p, 'nick', 'uid', 'starCode') && typeof p.nick === 'string' && p.nick.trim().length > 0 &&
    Array.from(p.nick).length <= 16 && !/[\u0000-\u001f\u007f]/.test(p.nick) &&
    typeof p.uid === 'string' && /^\d{0,20}$/.test(p.uid) &&
    typeof p.starCode === 'string' && /^[A-Za-z0-9_-]{0,32}$/.test(p.starCode) && !!(p.uid || p.starCode);
}

function consignment(entry: unknown) {
  if (!fields(entry, 'itemId', 'quantityMin', 'quantityMax', 'priceMin', 'priceMax', 'stars', 'size', 'sizeTag',
    'shiny', 'xianyuPrice', 'xianyuUrl') || !integer(entry.itemId) || entry.shiny !== false ||
    entry.xianyuPrice !== null || entry.xianyuUrl !== null || entry.priceMin !== entry.priceMax) return false;
  const item = getConsignmentItem(entry.itemId);
  if (!item) return false;
  // 采集来源用 0 表示未提供价格或体长。仅在复用投稿校验时填入下界，保留原始快照。
  const check = { ...entry };
  if (entry.size === 0 && item.size) check.size = item.size.min;
  if (entry.priceMin === 0) {
    const stars = entry.stars === 2 || entry.stars === 3 ? entry.stars : 1;
    check.priceMin = check.priceMax = getConsignmentPriceRange(item.basePrice, stars).min;
  }
  const result = validateConsignment(check);
  return result.ok && entry.sizeTag === getConsignmentSizeTag(item, entry.size === 0 ? 0 : result.value.size);
}

export function validSnapshot(channel: string, period: string, data: unknown): boolean {
  const crops = channel === 'crops';
  const listings = channel === 'consignments';
  if (!crops && !listings && channel !== 'shop') return false;
  const name = listings ? 'entry' : crops ? 'entries' : 'items';
  const rows = listings ? data : fields(data, 'posts', 'totals') && data.posts;
  if (!Array.isArray(rows)) return false;
  const ids = new Set<string>();
  const counts = new Map<number, number>();
  for (const row of rows) {
    if (!fields(row, 'id', 'period', 'createdAt', 'updatedAt', 'profile', name) || row.period !== period ||
      typeof row.id !== 'string' || !/^[A-Za-z0-9_-]{16}$/.test(row.id) || ids.has(row.id) ||
      !profile(row.profile) || !integer(row.createdAt) || !integer(row.updatedAt, row.createdAt)) return false;
    ids.add(row.id);
    if (listings) {
      if (!consignment(row.entry)) return false;
      continue;
    }
    const items = row[name];
    if (!Array.isArray(items) || !items.length) return false;
    let last = 0, latest = 0;
    for (const item of items) {
      if (crops) {
        if (!fields(item, 'cropId', 'price', 'updatedAt', 'reports', 'likes') || !integer(item.price) || item.price > 99) return false;
      } else if (!fields(item, 'itemId', 'updatedAt', 'reports', 'likes') &&
        !(fields(item, 'itemId', 'updatedAt', 'reports', 'likes', 'inside') && item.inside === true)) return false;
      const id = crops ? item.cropId : item.itemId;
      if (!integer(id, last + 1) || item.likes !== 0 || item.reports !== 0 || !integer(item.updatedAt, row.createdAt)) return false;
      last = id;
      latest = Math.max(latest, item.updatedAt);
      const count = (counts.get(id) ?? 0) + 1;
      if (count > (crops ? 20 : 10)) return false;
      counts.set(id, count);
    }
    if (latest !== row.updatedAt) return false;
  }
  if (listings) return true;
  // 菜价每种本地保留 30 名，只公开前 20 名，totals 按截取前统计。
  let maxPosts = rows.length;
  if (crops) for (const count of counts.values()) if (count === 20) maxPosts += 10;
  return fields(data, 'posts', 'totals') && fields(data.totals, 'posts', 'items') && data.totals.items === counts.size &&
    integer(data.totals.posts, rows.length) && data.totals.posts <= maxPosts;
}

async function readText(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0, text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

function reply(status: number) {
  return Response.json({ success: status === 200 }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function onRequestPut(ctx: MarketContext): Promise<Response> {
  const { request, env, params: { channel, period } } = ctx;
  const key = env.MARKET_SYNC_KEY;
  if (!key || !keyPattern.test(key)) return reply(503);
  if (!authorized(request.headers.get('Authorization'), key)) return reply(401);
  if (channel !== 'shop' && channel !== 'crops' && channel !== 'consignments') return reply(404);
  const current = channel === 'crops' ? cropPeriod() : shopPeriod();
  if (current.period !== period) return reply(409);
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415);
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) return reply(413);
  let text: string | null;
  try {
    text = await readText(request);
    if (text === null) return reply(413);
    if (!validSnapshot(channel, period, JSON.parse(text))) return reply(400);
  } catch { return reply(400); }
  const resetAt = Date.parse(current.resetAt);
  if (Date.now() >= resetAt) return reply(409);
  if (!env.DB) return reply(503);
  try {
    if (await saveSnapshot(env.DB, channel, period, resetAt, text)) await clearMarketView(ctx, channel, period);
    return reply(200);
  } catch { return reply(503); }
}
