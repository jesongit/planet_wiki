import { currentConsignmentPeriod, readConsignmentBody, requireConsignmentId } from "../../../../_lib/consignment-request.ts";
import { markConsignmentSoldOut, soldOutUnavailable } from "../../../../_lib/consignment-sold-out.ts";
import { assertSameOrigin, handle, HttpError, noContent } from "../../../../_lib/http.ts";
import { requireDb } from "../../../../_lib/pipeline.ts";
import type { MarketContext } from "../../../../_lib/types.ts";

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  assertSameOrigin(ctx.request);
  const id = requireConsignmentId(ctx);
  const { period } = await readConsignmentBody(ctx.request);
  if (typeof period !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    throw new HttpError(400, "INVALID_FIELD", "缺少有效的寄售周期", "period");
  }
  const current = currentConsignmentPeriod(period, Date.now());
  const kv = ctx.env.KV;
  if (!kv) throw soldOutUnavailable();
  await markConsignmentSoldOut(requireDb(ctx), kv, current, id);
  return noContent();
});
