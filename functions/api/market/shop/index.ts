import { clearMarketView } from "../../../_lib/market-edge.ts";
import type { MarketContext } from "../../../_lib/types.ts";
import { badRequest, handle, json, readJsonBody } from "../../../_lib/http.ts";
import { shopPeriod } from "../../../_lib/period.ts";
import { normalizeProfile, validateShopItems } from "../../../_lib/validate.ts";
import { prepareKvRankedWrite, readKvRanked, writeKvRanked } from "../../../_lib/kv-ranked.ts";

export const onRequestGet = (ctx: MarketContext): Promise<Response> =>
  handle(async () => json(await readKvRanked(ctx, "shop")), "shop.read");

export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const at = Date.now();
  const { kv, catalog } = await prepareKvRankedWrite(ctx);
  const body = (await readJsonBody(ctx.request)) as Record<string, unknown> | null;
  const profile = normalizeProfile(body?.profile);
  if (!profile.ok) throw badRequest(profile.error);
  const items = validateShopItems(body?.items, catalog);
  if (!items.ok) throw badRequest(items.error);

  const current = shopPeriod(at);
  const submission = { profile: profile.value, at, items: items.value.map(({ itemId, inside }) => ({ catalogId: itemId, inside })) };
  const result = await writeKvRanked(kv, catalog, "shop", current, submission, "confirmed");
  if ("conflicts" in result) throw new Error("商店合并出现非预期价格冲突");
  await clearMarketView(ctx, 'shop', current.period);
  const post = result.post;
  if (!post || !("items" in post)) throw new Error("商店发布结果缺少商品");
  return json({ post: { ...post, items: post.items.filter(({ itemId }) => catalog.itemIds.has(itemId)) } }, 201);
});
