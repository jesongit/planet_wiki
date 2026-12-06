/**
 * GET /api/market/state → { now, crop: { period, resetAt }, shop: { period, resetAt } }
 * 纯计算，不碰数据库；也可以用它做健康检查。
 */
import { handle, json } from "../../_lib/http.ts";
import { marketPeriods } from "../../_lib/period.ts";
import type { MarketContext } from "../../_lib/types.ts";

export const onRequestGet = (_ctx: MarketContext): Promise<Response> =>
  handle(async () => json(marketPeriods()));
