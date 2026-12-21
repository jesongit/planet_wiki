import type { MarketContext } from './types.ts';

// 只缓存合并后的公开榜单。编辑凭据、请求头、搜索词和用户身份验证结果均不进入缓存。
const ttl = 60;
const refreshInterval = 5_000;
type Reader = { invalid: boolean; refreshing: boolean; replacement?: unknown };
const active = new Map<string, Set<Reader>>();
function key(ctx: MarketContext, channel: string, period: string) {
  return new URL(`/__market_public/v3/${channel}/${period}`, ctx.request.url).href;
}

export async function clearMarketView(ctx: MarketContext, channel: string, period: string) {
  if (typeof caches === 'undefined') return;
  const url = key(ctx, channel, period);
  for (const token of active.get(url) ?? []) token.invalid = true;
  try { await (await caches.open('market-public-v1')).delete(url); }
  catch { /* 缓存失效失败不影响已成功的写入，旧视图到期后自动淘汰。 */ }
}

export async function marketView<T>(ctx: MarketContext | undefined, channel: string, period: string, load: () => Promise<T>): Promise<T> {
  if (!ctx || typeof caches === 'undefined') return load();
  const url = key(ctx, channel, period);
  const fresh = new URL(ctx.request.url).searchParams.get('fresh') === '1';
  const token: Reader = { invalid: false, refreshing: false };
  const pending = active.get(url) ?? new Set<Reader>();
  active.set(url, pending);
  pending.add(token);
  try {
    let cache: Cache;
    try {
      cache = await caches.open('market-public-v1');
      const hit = await cache.match(url);
      if (hit) {
        const entry = await hit.json() as { expires: number; refreshAfter: number; value: T };
        const now = Date.now();
        if (!token.invalid && token.replacement === undefined && entry.expires > now) {
          // 普通命中不推迟手动刷新。刷新期间只复用有效快照，不跨 Workers 请求共享在途 I/O。
          if (!fresh || now < entry.refreshAfter || [...pending].some(r => !r.invalid && r.refreshing && r.replacement === undefined)) {
            return entry.value;
          }
        }
      }
    } catch { return load(); }
    if (!token.invalid && token.replacement !== undefined) return token.replacement as T;
    token.refreshing = fresh;
    const value = await load();
    if (!token.invalid) {
      if (token.replacement !== undefined) return token.replacement as T;
      // 慢查询即使晚于手动刷新返回，也不能把旧数据写回缓存。
      if (fresh) {
        for (const reader of pending) if (reader !== token && !reader.invalid) reader.replacement = value;
      }
      const now = Date.now();
      try {
        await cache.put(url, Response.json({ expires: now + ttl * 1000, refreshAfter: fresh ? now + refreshInterval : 0, value }, {
          headers: { 'Cache-Control': `public, max-age=${ttl}` },
        }));
        if (token.invalid || token.replacement !== undefined) await cache.delete(url);
      } catch {
        // 新快照过大等写入失败时，尽量淘汰刷新前的旧快照。
        if (fresh && !token.invalid && token.replacement === undefined) await cache.delete(url).catch(() => {});
      }
    }
    return value;
  } finally {
    pending.delete(token);
    if (!pending.size) active.delete(url);
  }
}
