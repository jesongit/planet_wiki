import { consignmentPeriodChanged, listConsignmentGroups, listConsignmentQuotes, listConsignments, publishConsignments } from "../../../_lib/consignments.ts";
import { currentConsignmentPeriod, readConsignmentBody, readConsignmentView, requireConsignmentEntries, requireConsignmentProfile } from "../../../_lib/consignment-request.ts";
import { readSoldOutIds, retrySoldOutFlush } from "../../../_lib/consignment-sold-out.ts";
import { handle, json } from "../../../_lib/http.ts";
import { shopPeriod } from "../../../_lib/period.ts";
import { prepareWriteNoCatalog, requireDb } from "../../../_lib/pipeline.ts";
import type { MarketContext } from "../../../_lib/types.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const params = new URL(ctx.request.url).searchParams;
  const query = readConsignmentView(params);
  const includePreview = query.view === "index" && params.get("preview") === "1";
  const db = requireDb(ctx);
  for (;;) {
    const period = shopPeriod(Date.now());
    if (query.view === "quotes" && ((query.period !== null && query.period !== period.period) ||
        (query.cursor !== null && query.cursor.period !== period.period))) {
      throw consignmentPeriodChanged();
    }
    const soldOutIds = await readSoldOutIds(ctx.env.KV, period.period);
    const payload = query.view === "index"
      ? await readIndex(db, period.period, soldOutIds, includePreview)
      : query.view === "quotes"
        ? { groups: await listConsignmentQuotes(db, period.period, soldOutIds, query.groups, query.cursor) }
        : { listings: await listConsignments(db, period.period, soldOutIds) };
    const now = Date.now();
    if (now < Date.parse(period.resetAt)) {
      retrySoldOutFlush(ctx, db, period, soldOutIds);
      return json({ now: new Date(now).toISOString(), ...period, ...payload });
    }
    // 查询跨过 06:00 时重新检查周期，绑定了旧周期的报价请求会返回 PERIOD_CHANGED。
  }
});

async function readIndex(db: ReturnType<typeof requireDb>, period: string, soldOutIds: ReadonlySet<string>, includePreview: boolean) {
  const groups = await listConsignmentGroups(db, period, soldOutIds);
  if (!includePreview || !groups.length) return { groups };
  const { DEFAULT_CONSIGNMENT_CATEGORY, CONSIGNMENT_CARDS_PER_PAGE, canPublishConsignment, getConsignmentItem } =
    await import("../../../../src/lib/consignment.ts");
  const initial = groups.filter(({ itemId }) => {
    const item = getConsignmentItem(itemId);
    return item?.category === DEFAULT_CONSIGNMENT_CATEGORY && canPublishConsignment(item);
  }).slice(0, CONSIGNMENT_CARDS_PER_PAGE).map(({ itemId, sizeTag, shiny }) => {
    const flag = shiny ? 1 : 0;
    return { itemId, sizeTag: sizeTag ?? "", shiny: flag, key: `${itemId}:${sizeTag ?? ""}:${flag}` } as const;
  });
  const preview = initial.length ? await listConsignmentQuotes(db, period, soldOutIds, initial, null) : [];
  return { groups, preview };
}

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const { db } = await prepareWriteNoCatalog(ctx, { cleanupExpiredLimits: true });
  const body = await readConsignmentBody(ctx.request);
  const profile = requireConsignmentProfile(body.profile);
  const entries = await requireConsignmentEntries(body.entries);
  const now = Date.now();
  const period = currentConsignmentPeriod(body.period, now);
  return json({ listings: await publishConsignments(db, period, profile, entries, now) }, 201);
});
