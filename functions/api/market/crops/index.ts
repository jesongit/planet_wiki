import type { MarketContext } from "../../../_lib/types.ts";
import { badRequest, handle, HttpError, json, readJsonBody } from "../../../_lib/http.ts";
import { cropPeriod } from "../../../_lib/period.ts";
import { normalizeProfile, validateCropEntries } from "../../../_lib/validate.ts";
import { writeSubmissions } from "../../../_lib/db.ts";
import { prepareWrite } from "../../../_lib/pipeline.ts";
import { clearRankedCache, readRankedMarket } from "../../../_lib/list-cache.ts";
import { cropConflictMessage } from "../../../_lib/merge.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> =>
  handle(async () => json(await readRankedMarket(ctx, "crops")), "crops.read");

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const at = Date.now();
  const { db, catalog } = await prepareWrite(ctx);
  const body = (await readJsonBody(ctx.request)) as Record<string, unknown> | null;
  const profile = normalizeProfile(body?.profile);
  if (!profile.ok) throw badRequest(profile.error);
  const entries = validateCropEntries(body?.entries, catalog);
  if (!entries.ok) throw badRequest(entries.error);

  const { period } = cropPeriod(at);
  const items = entries.value.map(({ cropId, price }) => ({ catalogId: cropId, price }));
  const result = await writeSubmissions(db, "crops", period, [{ profile: profile.value, at, items }],
    body?.confirmReplace === true ? "confirmed" : "interactive").finally(() => clearRankedCache(ctx, "crops", period));
  if ("conflicts" in result) {
    const message = cropConflictMessage(result.conflicts, (cropId) =>
      catalog.catalog.crops.crops.find((crop) => crop.cropId === cropId)?.name ?? "该作物");
    throw new HttpError(409, "REPLACE_CONFIRM", message, undefined, { conflicts: result.conflicts });
  }
  return json({ post: result.post }, 201);
});
