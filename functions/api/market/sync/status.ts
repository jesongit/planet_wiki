import type { MarketContext } from '../../../_lib/types.ts';
import { checkSyncAccess } from '../../../_lib/market-sync-auth.ts';
import { snapshotDigest } from '../../../_lib/market-d1.ts';
import { cropPeriod, shopPeriod } from '../../../_lib/period.ts';

// 只查当前快照的摘要，避免拉回玩家资料或把投稿、售罄后的榜单拿来比较。
export async function onRequestGet({ request, env }: MarketContext): Promise<Response> {
  const headers = { 'Cache-Control': 'private, no-store' };
  const fail = (status: number) => Response.json({ success: false }, { status, headers });
  const error = checkSyncAccess(request, env.MARKET_SYNC_KEY);
  if (error) return fail(error);
  const db = env.DB;
  if (!db) return fail(503);
  const now = Date.now();
  const crop = cropPeriod(now), shop = shopPeriod(now);
  try {
    const rows = await Promise.all(['crops', 'shop', 'consignments'].map(async channel => {
      const { period } = channel === 'crops' ? crop : shop;
      const digest = await snapshotDigest(db, channel, period);
      if (digest !== null && (typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest))) {
        throw new Error('Invalid snapshot digest');
      }
      return [channel, { period, digest }];
    }));
    if (Date.now() >= Date.parse(crop.resetAt)) return fail(409);
    return Response.json({ success: true, channels: Object.fromEntries(rows) }, { headers });
  } catch { return fail(503); }
}
