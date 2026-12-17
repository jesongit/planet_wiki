import { clearMarketView } from "../../../_lib/market-edge.ts";
import { currentConsignmentPeriod, readConsignmentBody, requireConsignmentEntry, requireConsignmentOwner } from "../../../_lib/consignment-request.ts";
import { handle, json, noContent } from "../../../_lib/http.ts";
import type { MarketContext } from "../../../_lib/types.ts";
import { authorizeMarketWrite } from "../../../_lib/market-kv.ts";
import { editKVConsignment, withdrawKVConsignment } from "../../../_lib/kv-consignments.ts";

export const onRequestPatch = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const kv = await authorizeMarketWrite(ctx);
  const body = await readConsignmentBody(ctx.request);
  const owner = requireConsignmentOwner(ctx, body);
  const entry = await requireConsignmentEntry(body.entry, "entry", ctx);
  const now = Date.now();
  const period = currentConsignmentPeriod(body.period, now);
  const listing = await editKVConsignment(kv, period, owner, entry, now);
  await clearMarketView(ctx, 'consignments', period.period);
  return json({ listing });
});

export const onRequestDelete = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const kv = await authorizeMarketWrite(ctx);
  const body = await readConsignmentBody(ctx.request);
  const owner = requireConsignmentOwner(ctx, body);
  const period = currentConsignmentPeriod(body.period, Date.now());
  await withdrawKVConsignment(kv, period, owner);
  await clearMarketView(ctx, 'consignments', period.period);
  return noContent();
});
