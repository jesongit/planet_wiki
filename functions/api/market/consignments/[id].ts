import { editConsignment, withdrawConsignment } from "../../../_lib/consignments.ts";
import { currentConsignmentPeriod, readConsignmentBody, requireConsignmentEntry, requireConsignmentOwner } from "../../../_lib/consignment-request.ts";
import { handle, json, noContent } from "../../../_lib/http.ts";
import { prepareWriteNoCatalog } from "../../../_lib/pipeline.ts";
import type { MarketContext } from "../../../_lib/types.ts";

export const onRequestPatch = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const { db } = await prepareWriteNoCatalog(ctx, { cleanupExpiredLimits: true });
  const body = await readConsignmentBody(ctx.request);
  const owner = requireConsignmentOwner(ctx, body);
  const entry = await requireConsignmentEntry(body.entry, "entry");
  const now = Date.now();
  const period = currentConsignmentPeriod(body.period, now);
  return json({ listing: await editConsignment(db, period, owner, entry, now) });
});

export const onRequestDelete = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const { db } = await prepareWriteNoCatalog(ctx, { cleanupExpiredLimits: true });
  const body = await readConsignmentBody(ctx.request);
  const owner = requireConsignmentOwner(ctx, body);
  const period = currentConsignmentPeriod(body.period, Date.now());
  await withdrawConsignment(db, period, owner);
  return noContent();
});
