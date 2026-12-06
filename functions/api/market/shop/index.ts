import type { MarketContext } from "../../../_lib/types.ts";
import { badRequest, handle, json, readJsonBody } from "../../../_lib/http.ts";
import { shopPeriod } from "../../../_lib/period.ts";
import { normalizeProfile, validateShopItems } from "../../../_lib/validate.ts";
import { listRankedPosts, writeSubmissions } from "../../../_lib/db.ts";
import { prepareRead, prepareWrite } from "../../../_lib/pipeline.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const db = await prepareRead(ctx);
  const now = Date.now();
  const { period, resetAt } = shopPeriod(now);
  const { posts, totals } = await listRankedPosts(db, "shop", period);
  return json({ now: new Date(now).toISOString(), period, resetAt, posts, totals });
});

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const at = Date.now();
  const { db, catalog } = await prepareWrite(ctx);
  const body = (await readJsonBody(ctx.request)) as Record<string, unknown> | null;
  const profile = normalizeProfile(body?.profile);
  if (!profile.ok) throw badRequest(profile.error);
  const items = validateShopItems(body?.items, catalog);
  if (!items.ok) throw badRequest(items.error);

  const { period } = shopPeriod(at);
  const result = await writeSubmissions(db, "shop", period, [{
    profile: profile.value, at, items: items.value.map(({ itemId }) => ({ catalogId: itemId })),
  }], "confirmed");
  if ("conflicts" in result) throw new Error("商店合并出现非预期价格冲突");
  return json({ post: result.post }, 201);
});
