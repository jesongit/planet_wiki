import type { MarketContext } from "../../../_lib/types.ts";
import { badRequest, handle, HttpError, json, readJsonBody } from "../../../_lib/http.ts";
import { cropPeriod } from "../../../_lib/period.ts";
import { normalizeProfile, validateCropEntries } from "../../../_lib/validate.ts";
import { listRankedPosts, writeSubmissions } from "../../../_lib/db.ts";
import { prepareRead, prepareWrite } from "../../../_lib/pipeline.ts";
import { cropConflictMessage } from "../../../_lib/merge.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const db = await prepareRead(ctx);
  const now = Date.now();
  const { period, resetAt } = cropPeriod(now);
  const { posts, totals } = await listRankedPosts(db, "crops", period);
  return json({ now: new Date(now).toISOString(), period, resetAt, posts, totals });
});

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
    body?.confirmReplace === true ? "confirmed" : "interactive");
  if ("conflicts" in result) {
    const message = cropConflictMessage(result.conflicts, (cropId) =>
      catalog.catalog.crops.crops.find((crop) => crop.cropId === cropId)?.name ?? "该作物");
    throw new HttpError(409, "REPLACE_CONFIRM", message, undefined, { conflicts: result.conflicts });
  }
  return json({ post: result.post }, 201);
});
