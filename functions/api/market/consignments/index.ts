import { clearMarketView } from "../../../_lib/market-edge.ts";
import { consignmentPeriodChanged } from "../../../_lib/consignments.ts";
import { consignmentLookup, currentConsignmentPeriod, readConsignmentBody, readConsignmentView, requireConsignmentEntries, requireConsignmentProfile } from "../../../_lib/consignment-request.ts";
import { handle, json } from "../../../_lib/http.ts";
import { shopPeriod } from "../../../_lib/period.ts";
import type { MarketContext } from "../../../_lib/types.ts";
import { authorizeMarketWrite, requireMarketKV } from "../../../_lib/market-kv.ts";
import { kvAllConsignments, kvConsignmentView, publishKVConsignments } from "../../../_lib/kv-consignments.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const params = new URL(ctx.request.url).searchParams;
  const query = readConsignmentView(params);
  const includePreview = query.view === "index" && params.get("preview") === "1";
  for (;;) {
    const period = shopPeriod(Date.now());
    if (query.view === "quotes" && ((query.period !== null && query.period !== period.period) ||
        (query.cursor !== null && query.cursor.period !== period.period))) {
      throw consignmentPeriodChanged();
    }
    const kv = requireMarketKV(ctx);
    let payload;
    if (query.view === "all") {
      payload = { listings: await kvAllConsignments(kv, period.period, ctx) };
    } else {
      const data = await kvConsignmentView(kv, period.period, ctx);
      payload = query.view === "index"
        ? await readIndex(data, includePreview, ctx)
        : query.view === "quotes" ? { groups: data.quotes(query.groups, query.cursor) } : { listings: data.listings };
    }
    const now = Date.now();
    if (now < Date.parse(period.resetAt)) {
      return json({ now: new Date(now).toISOString(), ...period, ...payload });
    }
    // 查询跨过 06:00 时重新检查周期，绑定了旧周期的报价请求会返回 PERIOD_CHANGED。
  }
});

async function readIndex({ groups, quotes }: Awaited<ReturnType<typeof kvConsignmentView>>, includePreview: boolean, ctx: MarketContext) {
  if (!includePreview || !groups.length) return { groups };
  const { DEFAULT_CONSIGNMENT_CATEGORY, CONSIGNMENT_CARDS_PER_PAGE, canPublishConsignment } =
    await import("../../../../src/lib/consignment.ts");
  const getConsignmentItem = await consignmentLookup(ctx);
  const initial = groups.filter(({ itemId }) => {
    const item = getConsignmentItem(itemId);
    return item?.category === DEFAULT_CONSIGNMENT_CATEGORY && canPublishConsignment(item);
  }).slice(0, CONSIGNMENT_CARDS_PER_PAGE).map(({ itemId, sizeTag, shiny }) => {
    const flag = shiny ? 1 : 0;
    return { itemId, sizeTag: sizeTag ?? "", shiny: flag, key: `${itemId}:${sizeTag ?? ""}:${flag}` } as const;
  });
  const preview = initial.length ? quotes(initial, null) : [];
  return { groups, preview };
}

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const kv = await authorizeMarketWrite(ctx);
  const body = await readConsignmentBody(ctx.request);
  const profile = requireConsignmentProfile(body.profile);
  const entries = await requireConsignmentEntries(body.entries, ctx);
  const now = Date.now();
  const period = currentConsignmentPeriod(body.period, now);
  const listings = await publishKVConsignments(kv, period, profile, entries, now);
  await clearMarketView(ctx, 'consignments', period.period);
  return json({ listings }, 201);
});
