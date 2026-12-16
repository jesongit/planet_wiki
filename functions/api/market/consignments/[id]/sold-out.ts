import { clearMarketView } from '../../../../_lib/market-edge.ts';
import { currentConsignmentPeriod, readConsignmentBody, requireConsignmentId } from "../../../../_lib/consignment-request.ts";
import { markConsignmentSoldOut, soldOutUnavailable } from "../../../../_lib/consignment-sold-out.ts";
import { handle, HttpError, noContent } from "../../../../_lib/http.ts";
import { prepareWriteNoCatalog } from "../../../../_lib/pipeline.ts";
import type { MarketContext } from "../../../../_lib/types.ts";
import { authorizeMarketWrite } from "../../../../_lib/market-kv.ts";
import { markKVSoldOut } from "../../../../_lib/kv-consignments.ts";

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const store = ctx.env.MARKET_STORAGE === "legacy" ? await prepareWriteNoCatalog(ctx) : { kv: await authorizeMarketWrite(ctx) };
  const id = requireConsignmentId(ctx);
  const { period } = await readConsignmentBody(ctx.request);
  if (typeof period !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    throw new HttpError(400, "INVALID_FIELD", "缺少有效的寄售周期", "period");
  }
  const current = currentConsignmentPeriod(period, Date.now());
  if ("db" in store) {
    if (!ctx.env.KV) throw soldOutUnavailable();
    await markConsignmentSoldOut(store.db, ctx.env.KV, current, id);
  } else await markKVSoldOut(store.kv, current, id);
  if ('kv' in store) await clearMarketView(ctx, 'consignments', current.period);
  return noContent();
});
