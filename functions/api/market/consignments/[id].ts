import { clearMarketView } from '../../../_lib/market-edge.ts';
import { editConsignment, withdrawConsignment } from "../../../_lib/consignments.ts";
import { currentConsignmentPeriod, readConsignmentBody, requireConsignmentEntry, requireConsignmentOwner } from "../../../_lib/consignment-request.ts";
import { handle, json, noContent } from "../../../_lib/http.ts";
import { prepareWriteNoCatalog } from "../../../_lib/pipeline.ts";
import type { MarketContext } from "../../../_lib/types.ts";
import { authorizeMarketWrite } from "../../../_lib/market-kv.ts";
import { editKVConsignment, withdrawKVConsignment } from "../../../_lib/kv-consignments.ts";

async function authorize(ctx: MarketContext) {
  return ctx.env.MARKET_STORAGE === "legacy" ? prepareWriteNoCatalog(ctx, { cleanupExpiredLimits: true })
    : { kv: await authorizeMarketWrite(ctx) };
}

export const onRequestPatch = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const store = await authorize(ctx);
  const body = await readConsignmentBody(ctx.request);
  const owner = requireConsignmentOwner(ctx, body);
  const entry = await requireConsignmentEntry(body.entry, "entry");
  const now = Date.now();
  const period = currentConsignmentPeriod(body.period, now);
  const listing = "db" in store ? await editConsignment(store.db, period, owner, entry, now)
    : await editKVConsignment(store.kv, period, owner, entry, now);
  if ('kv' in store) await clearMarketView(ctx, 'consignments', period.period);
  return json({ listing });
});

export const onRequestDelete = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const store = await authorize(ctx);
  const body = await readConsignmentBody(ctx.request);
  const owner = requireConsignmentOwner(ctx, body);
  const period = currentConsignmentPeriod(body.period, Date.now());
  if ("db" in store) await withdrawConsignment(store.db, period, owner);
  else await withdrawKVConsignment(store.kv, period, owner);
  if ('kv' in store) await clearMarketView(ctx, 'consignments', period.period);
  return noContent();
});
