import { D1Market, type MarketStore } from './market-d1.ts';
import type { MarketContext } from './types.ts';
import { randomId, sha256Hex } from './crypto.ts';
import { HttpError, assertRateLimit, assertSameOrigin, clientIp, isMarketDev, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } from './http.ts';
import { verifyMpSession } from './mp-session.ts';

export function requireMarketKV(ctx: MarketContext): MarketStore {
  if (ctx.env.DB) return new D1Market(ctx.env.DB);
  if (ctx.env.MARKET_D1_REQUIRED === '1' || !ctx.env.KV) throw new HttpError(503, 'NOT_CONFIGURED', '市场存储尚未配置');
  return ctx.env.KV;
}

// 每个请求独立记录，避免同一个计数键每秒只能写一次。跨节点限流受 KV 可见性延迟影响。
export async function authorizeMarketWrite(ctx: MarketContext): Promise<MarketStore> {
  const session = await verifyMpSession(ctx.request, ctx.env);
  if (!session) assertSameOrigin(ctx.request);
  const kv = requireMarketKV(ctx);
  if (!session && isMarketDev(ctx.env)) return kv;
  await limitWrite(kv, 'market', session?.subject ?? `ip:${clientIp(ctx.request)}`);
  return kv;
}

// 市场与手账使用各自的限额，键里不保存明文 IP 或会话身份。
export async function limitWrite(kv: MarketStore, scope: 'market' | 'journal-share', identity: string) {
  if (kv instanceof D1Market) return kv.limit(scope, identity);
  const now = Date.now();
  const bucket = Math.floor(now / RATE_LIMIT_WINDOW_MS);
  const actor = await sha256Hex(identity);
  const prefix = `${scope}:rate:${bucket}:${actor}:`;
  const count = (await kv.list({ prefix, limit: RATE_LIMIT_MAX })).keys.length;
  const retryAfterSec = Math.ceil(((bucket + 1) * RATE_LIMIT_WINDOW_MS - now) / 1000);
  assertRateLimit({ allowed: count < RATE_LIMIT_MAX, count: count + 1, retryAfterSec });
  await kv.put(prefix + randomId(), '1', { expirationTtl: retryAfterSec + 60 });
}

export function readSnapshot<T>(kv: MarketStore, channel: string, period: string): Promise<T | null> {
  if (kv instanceof D1Market) return kv.snapshot<T>(channel, period);
  return kv.get<T>(`market:public:v1:${channel}:${period}`, 'json');
}

export async function readPlayerValues<T>(kv: MarketStore, prefix: string): Promise<T[]> {
  if (kv instanceof D1Market) return [...(await kv.events<T>(prefix)).values()];
  const values: T[] = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list<T>({ prefix, cursor });
    const missing: string[] = [];
    for (const key of page.keys) {
      if (key.metadata != null) values.push(key.metadata);
      else missing.push(key.name);
    }
    for (let i = 0; i < missing.length; i += 100) {
      const names = missing.slice(i, i + 100);
      const found = await kv.get<T>(names, 'json');
      for (const value of found.values()) if (value !== null) values.push(value);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return values;
}
