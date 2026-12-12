import type { MarketContext } from "../../../_lib/types.ts";
import { badRequest, handle, json, readJsonBody } from "../../../_lib/http.ts";
import { shopPeriod } from "../../../_lib/period.ts";
import { normalizeProfile, validateShopItems } from "../../../_lib/validate.ts";
import { writeSubmissions } from "../../../_lib/db.ts";
import { prepareWrite } from "../../../_lib/pipeline.ts";
import { clearRankedCache, readRankedMarket } from "../../../_lib/list-cache.ts";
import { readShopPage } from "../../../_lib/shop-page.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const params = new URL(ctx.request.url).searchParams;
  return json(await (params.get("view") === "page" ? readShopPage(ctx, params) : readRankedMarket(ctx, "shop")));
}, "shop.read");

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
    profile: profile.value, at, items: items.value.map(({ itemId, inside }) => ({ catalogId: itemId, inside })),
  }], "confirmed").finally(() => clearRankedCache(ctx, "shop", period));
  if ("conflicts" in result) throw new Error("商店合并出现非预期价格冲突");
  const post = result.post;
  if (!post || !("items" in post)) throw new Error("商店发布结果缺少商品");
  return json({ post: { ...post, items: post.items.filter(({ itemId }) => catalog.itemIds.has(itemId)) } }, 201);
});
