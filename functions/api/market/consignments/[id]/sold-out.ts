import { clearMarketView } from '../../../../_lib/market-edge.ts';
import { currentConsignmentPeriod, readConsignmentBody, requireConsignmentId } from "../../../../_lib/consignment-request.ts";
import { handle, HttpError, noContent } from "../../../../_lib/http.ts";
import type { MarketContext } from "../../../../_lib/types.ts";
import { authorizeMarketWrite } from "../../../../_lib/market-kv.ts";
import { markKVSoldOut } from "../../../../_lib/kv-consignments.ts";

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const kv = await authorizeMarketWrite(ctx);
  const id = requireConsignmentId(ctx);
  const { period } = await readConsignmentBody(ctx.request);
  if (typeof period !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    throw new HttpError(400, "INVALID_FIELD", "缺少有效的寄售周期", "period");
  }
  const current = currentConsignmentPeriod(period, Date.now());
  await markKVSoldOut(kv, current, id);
  await clearMarketView(ctx, 'consignments', current.period);
  return noContent();
});
