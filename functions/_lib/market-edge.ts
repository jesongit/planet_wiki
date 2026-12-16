import type { MarketContext } from './types.ts';

// 只缓存合并后的公开榜单。编辑凭据、请求头、搜索词和用户身份验证结果均不进入缓存。
const ttl = 60;
const active = new Map<string, Set<{ invalid: boolean }>>();
function key(ctx: MarketContext, channel: string, period: string) {
  return new URL(`/__market_public/v1/${channel}/${period}`, ctx.request.url).href;
}

export async function clearMarketView(ctx: MarketContext, channel: string, period: string) {
  if (typeof caches === 'undefined') return;
  const url = key(ctx, channel, period);
  for (const token of active.get(url) ?? []) token.invalid = true;
  try { await (await caches.open('market-public-v1')).delete(url); }
  catch { /* 缓存失效失败不影响已成功的 KV 写入，旧视图到期后自动淘汰。 */ }
}

export async function marketView<T>(ctx: MarketContext | undefined, channel: string, period: string, load: () => Promise<T>): Promise<T> {
  if (!ctx || typeof caches === 'undefined') return load();
  const url = key(ctx, channel, period);
  const token = { invalid: false };
  const pending = active.get(url) ?? new Set<typeof token>();
  active.set(url, pending);
  pending.add(token);
  try {
    let cache: Cache;
    try {
      cache = await caches.open('market-public-v1');
      const hit = await cache.match(url);
      if (hit) {
        const entry = await hit.json() as { expires: number; value: T };
        if (!token.invalid && entry.expires > Date.now()) return entry.value;
      }
    } catch { return load(); }
    const value = await load();
    if (!token.invalid) {
      try {
        await cache.put(url, Response.json({ expires: Date.now() + ttl * 1000, value }, {
          headers: { 'Cache-Control': `public, max-age=${ttl}` },
        }));
        if (token.invalid) await cache.delete(url);
      } catch { /* Cache API 不可用或快照过大时直接使用本次结果。 */ }
    }
    return value;
  } finally {
    pending.delete(token);
    if (!pending.size) active.delete(url);
  }
}
