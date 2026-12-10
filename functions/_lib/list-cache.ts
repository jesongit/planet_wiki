import { listRankedPosts } from "./db.ts";
import { cropPeriod, shopPeriod } from "./period.ts";
import { prepareRead, requireCatalog } from "./pipeline.ts";
import type { MarketChannel, MarketContext, PeriodInfo } from "./types.ts";

type RankedPosts = Awaited<ReturnType<typeof listRankedPosts>>;
type CachedPosts = RankedPosts & { expiresAt: number };
const ttlSeconds = 60;

function cacheKey(channel: MarketChannel, period: string) {
  const version = channel === "shop" ? 3 : 1;
  return `market:v${version}:${channel}:${period}`;
}

export const shopPageCacheKey = (period: string) => `market:shop:page:v1:${period}`;

export async function clearRankedCache(ctx: MarketContext, channel: MarketChannel, period: string) {
  const kv = ctx.env.KV;
  if (!kv) return;
  const keys = [cacheKey(channel, period)];
  if (channel === "shop") keys.push(shopPageCacheKey(period));
  await Promise.all(keys.map((key) => kv.delete(key).catch((error) => {
    console.warn("[market] KV delete failed", error);
  })));
}

async function rankedPosts(ctx: MarketContext, channel: MarketChannel, { period, resetAt }: PeriodInfo, now: number) {
  // 商店旧接口仍供旧页面调用，整批结果只直接返回。商店缓存改由分页接口负责。
  const cache = channel === "crops" && new URL(ctx.request.url).searchParams.get("fresh") !== "1" ? ctx.env.KV : undefined;
  const key = cacheKey(channel, period);
  if (cache) {
    const hit = await cache.get<CachedPosts>(key, "json").catch((error) => {
      console.warn("[market] KV read failed", error);
      return null;
    });
    if (hit && hit.expiresAt > Date.now()) return { posts: hit.posts, totals: hit.totals };
  }

  const [db, catalog] = await Promise.all([
    prepareRead(ctx),
    channel === "shop" ? requireCatalog(ctx) : undefined,
  ]);
  const result = await listRankedPosts(db, channel, period, catalog?.itemIds);
  const expiresAt = Math.min(Date.parse(resetAt), now + ttlSeconds * 1000);
  if (cache && expiresAt > Date.now()) {
    ctx.waitUntil(cache.put(key, JSON.stringify({ ...result, expiresAt }), { expirationTtl: ttlSeconds }).catch((error) => {
      console.warn("[market] KV write failed", error);
    }));
  }
  return result;
}

export async function readRankedMarket(ctx: MarketContext, channel: MarketChannel) {
  const getPeriod = channel === "crops" ? cropPeriod : shopPeriod;
  for (;;) {
    const startedAt = Date.now();
    const current = getPeriod(startedAt);
    const result = await rankedPosts(ctx, channel, current, startedAt);
    const now = Date.now();
    // 查询可能跨过换期边界，重新取新周期的数据和倒计时。
    if (now < Date.parse(current.resetAt)) return { now: new Date(now).toISOString(), ...current, ...result };
  }
}
