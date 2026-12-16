import { clearMarketView } from '../../../_lib/market-edge.ts';
import type { MarketContext } from "../../../_lib/types.ts";
import { badRequest, handle, HttpError, json, readJsonBody } from "../../../_lib/http.ts";
import { cropPeriod } from "../../../_lib/period.ts";
import { normalizeProfile, validateCropEntries } from "../../../_lib/validate.ts";
import { writeSubmissions } from "../../../_lib/db.ts";
import { prepareWrite } from "../../../_lib/pipeline.ts";
import { clearRankedCache, readRankedMarket } from "../../../_lib/list-cache.ts";
import { cropConflictMessage } from "../../../_lib/merge.ts";
import { prepareKvRankedWrite, readKvRanked, writeKvRanked } from "../../../_lib/kv-ranked.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> =>
  handle(async () => json(await (ctx.env.MARKET_STORAGE === "legacy" ? readRankedMarket(ctx, "crops") : readKvRanked(ctx, "crops"))), "crops.read");

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const at = Date.now();
  const store = await (ctx.env.MARKET_STORAGE === "legacy" ? prepareWrite(ctx) : prepareKvRankedWrite(ctx));
  const { catalog } = store;
  const body = (await readJsonBody(ctx.request)) as Record<string, unknown> | null;
  const profile = normalizeProfile(body?.profile);
  if (!profile.ok) throw badRequest(profile.error);
  const entries = validateCropEntries(body?.entries, catalog);
  if (!entries.ok) throw badRequest(entries.error);

  const current = cropPeriod(at);
  const items = entries.value.map(({ cropId, price }) => ({ catalogId: cropId, price }));
  const submission = { profile: profile.value, at, items };
  const mode = body?.confirmReplace === true ? "confirmed" : "interactive";
  const result = "kv" in store ? await writeKvRanked(store.kv, catalog, "crops", current, submission, mode)
    : await writeSubmissions(store.db, "crops", current.period, [submission], mode)
      .finally(() => clearRankedCache(ctx, "crops", current.period));
  if ("conflicts" in result) {
    const message = cropConflictMessage(result.conflicts, (cropId) =>
      catalog.catalog.crops.crops.find((crop) => crop.cropId === cropId)?.name ?? "该作物");
    throw new HttpError(409, "REPLACE_CONFIRM", message, undefined, { conflicts: result.conflicts });
  }
  if ('kv' in store) await clearMarketView(ctx, 'crops', current.period);
  return json({ post: result.post }, 201);
});
