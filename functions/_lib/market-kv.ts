import { D1Market, type MarketStore } from './market-d1.ts';
import type { KVNamespace } from '@cloudflare/workers-types';
import type { MarketContext } from './types.ts';
import { randomId, sha256Hex } from './crypto.ts';
import { HttpError, assertRateLimit, assertSameOrigin, clientIp, isMarketDev, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } from './http.ts';
import { verifyMpSession } from './mp-session.ts';

export function requireMarketKV(ctx: MarketContext): MarketStore {
  if (ctx.env.DB) return new D1Market(ctx.env.DB, ctx.env.MARKET_KV_TRANSITION === '1' ? { kv: ctx.env.KV } : undefined);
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

export const playerPrefix = (channel: string, period: string) => `market:player:v1:${channel}:${period}:`;

async function kvEvents<T>(kv: KVNamespace, prefix: string, batch: string) {
  const values = new Map<string,T>();
  let cursor: string | undefined;
  do {
    const page = await kv.list<T>({ prefix: prefix + batch, cursor });
    const missing: string[] = [];
    for (const key of page.keys) {
      if (key.metadata != null) values.set(key.name.slice(prefix.length), key.metadata);
      else missing.push(key.name);
    }
    for (let i = 0; i < missing.length; i += 50) {
      const names = missing.slice(i, i + 50);
      const found = names.length === 1 ? new Map([[names[0], await kv.get<T>(names[0], 'json')]])
        : await kv.get<T>(names, 'json');
      for (const [name,value] of found) if (value !== null) values.set(name.slice(prefix.length), value);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return values;
}

// 两库同一事件只重放一次；同毫秒按 KV、D1 及各自事件 ID 的固定顺序重放。
export async function readPlayerValues<T>(store: MarketStore, channel: string, period: string, batch = ''): Promise<T[]> {
  const prefix = playerPrefix(channel, period);
  const [changes, legacy] = await Promise.all([
    store instanceof D1Market ? store.events<T>(prefix) : new Map<string,T>(),
    store instanceof D1Market ? store.legacyPlayers(channel, period) : store,
  ]);
  const previous = legacy ? await kvEvents<T>(legacy, prefix, batch) : new Map<string,T>();
  for (const key of changes.keys()) previous.delete(key);
  const sorted = (events: Map<string,T>) => [...events.keys()].filter(key => key.startsWith(batch)).sort().map(key => events.get(key)!);
  return [...sorted(previous), ...sorted(changes)];
}
