import { listConsignments, publishConsignments } from "../../../_lib/consignments.ts";
import { currentConsignmentPeriod, readConsignmentBody, requireConsignmentEntries, requireConsignmentProfile } from "../../../_lib/consignment-request.ts";
import { readSoldOutIds, retrySoldOutFlush } from "../../../_lib/consignment-sold-out.ts";
import { handle, json } from "../../../_lib/http.ts";
import { shopPeriod } from "../../../_lib/period.ts";
import { prepareWriteNoCatalog, requireDb } from "../../../_lib/pipeline.ts";
import type { MarketContext } from "../../../_lib/types.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const db = requireDb(ctx);
  for (;;) {
    const period = shopPeriod(Date.now());
    const soldOutIds = await readSoldOutIds(ctx.env.KV, period.period);
    const listings = await listConsignments(db, period.period, soldOutIds);
    const now = Date.now();
    // 查询跨过换期边界时，用新周期重新读取。
    if (now < Date.parse(period.resetAt)) {
      retrySoldOutFlush(ctx, db, period, soldOutIds);
      return json({ now: new Date(now).toISOString(), ...period, listings });
    }
  }
});

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const { db } = await prepareWriteNoCatalog(ctx, { cleanupExpiredLimits: true });
  const body = await readConsignmentBody(ctx.request);
  const profile = requireConsignmentProfile(body.profile);
  const entries = await requireConsignmentEntries(body.entries);
  const now = Date.now();
  const period = currentConsignmentPeriod(body.period, now);
  return json({ listings: await publishConsignments(db, period, profile, entries, now) }, 201);
});
