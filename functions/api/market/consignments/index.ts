import { clearMarketView } from '../../../_lib/market-edge.ts';
import { consignmentPeriodChanged, listConsignmentGroups, listConsignmentQuotes, listConsignments, publishConsignments } from "../../../_lib/consignments.ts";
import { currentConsignmentPeriod, readConsignmentBody, readConsignmentView, requireConsignmentEntries, requireConsignmentProfile } from "../../../_lib/consignment-request.ts";
import { readSoldOutIds, retrySoldOutFlush } from "../../../_lib/consignment-sold-out.ts";
import { handle, json } from "../../../_lib/http.ts";
import { shopPeriod } from "../../../_lib/period.ts";
import { prepareWriteNoCatalog, requireDb } from "../../../_lib/pipeline.ts";
import type { MarketContext } from "../../../_lib/types.ts";
import { authorizeMarketWrite, requireMarketKV } from "../../../_lib/market-kv.ts";
import { kvConsignmentView, publishKVConsignments } from "../../../_lib/kv-consignments.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const params = new URL(ctx.request.url).searchParams;
  const query = readConsignmentView(params);
  const includePreview = query.view === "index" && params.get("preview") === "1";
  const db = ctx.env.MARKET_STORAGE === "legacy" ? requireDb(ctx) : null;
  for (;;) {
    const period = shopPeriod(Date.now());
    if (query.view === "quotes" && ((query.period !== null && query.period !== period.period) ||
        (query.cursor !== null && query.cursor.period !== period.period))) {
      throw consignmentPeriodChanged();
    }
    const soldOutIds = db ? await readSoldOutIds(ctx.env.KV, period.period) : new Set<string>();
    let payload;
    if (db) {
      payload = query.view === "index"
        ? await readIndex(await listConsignmentGroups(db, period.period, soldOutIds), includePreview,
          keys => listConsignmentQuotes(db, period.period, soldOutIds, keys, null))
        : query.view === "quotes"
          ? { groups: await listConsignmentQuotes(db, period.period, soldOutIds, query.groups, query.cursor) }
          : { listings: await listConsignments(db, period.period, soldOutIds) };
    } else {
      const data = await kvConsignmentView(requireMarketKV(ctx), period.period, ctx);
      payload = query.view === "index"
        ? await readIndex(data.groups, includePreview, async keys => data.quotes(keys, null))
        : query.view === "quotes" ? { groups: data.quotes(query.groups, query.cursor) } : { listings: data.listings };
    }
    const now = Date.now();
    if (now < Date.parse(period.resetAt)) {
      if (db) retrySoldOutFlush(ctx, db, period, soldOutIds);
      return json({ now: new Date(now).toISOString(), ...period, ...payload });
    }
    // 查询跨过 06:00 时重新检查周期，绑定了旧周期的报价请求会返回 PERIOD_CHANGED。
  }
});

async function readIndex(groups: Awaited<ReturnType<typeof listConsignmentGroups>>, includePreview: boolean,
  quotes: (groups: Parameters<typeof listConsignmentQuotes>[3]) => ReturnType<typeof listConsignmentQuotes>) {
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
  const preview = initial.length ? await quotes(initial) : [];
  return { groups, preview };
}

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const store = ctx.env.MARKET_STORAGE === "legacy" ? await prepareWriteNoCatalog(ctx, { cleanupExpiredLimits: true })
    : { kv: await authorizeMarketWrite(ctx) };
  const body = await readConsignmentBody(ctx.request);
  const profile = requireConsignmentProfile(body.profile);
  const entries = await requireConsignmentEntries(body.entries);
  const now = Date.now();
  const period = currentConsignmentPeriod(body.period, now);
  const listings = "db" in store ? await publishConsignments(store.db, period, profile, entries, now)
    : await publishKVConsignments(store.kv, period, profile, entries, now);
  if ('kv' in store) await clearMarketView(ctx, 'consignments', period.period);
  return json({ listings }, 201);
});
