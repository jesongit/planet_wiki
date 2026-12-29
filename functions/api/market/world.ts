import { handle, badRequest, HttpError, json, readJsonBody } from "../../_lib/http.ts";
import { authorizeMarketWrite } from "../../_lib/market-kv.ts";
import { clearMarketView } from "../../_lib/market-edge.ts";
import { requireCatalog } from "../../_lib/pipeline.ts";
import { cropPeriod, shopPeriod } from "../../_lib/period.ts";
import { normalizeProfile, validateCropEntries, validateShopItems } from "../../_lib/validate.ts";
import { writeKvRanked } from "../../_lib/kv-ranked.ts";
import { consignmentLookup, requireConsignmentEntries } from "../../_lib/consignment-request.ts";
import { isConsignmentId } from "../../_lib/consignments.ts";
import { worldSales, publishKVConsignments } from "../../_lib/kv-consignments.ts";
import type { MarketContext } from "../../_lib/types.ts";

type Channel = "crops" | "shop" | "consignments" | "sold";
type Part = Record<string, unknown> & { channel: Channel; period: string };

function checkParts(input: unknown): Part[] {
  const limits = new Map<Channel, number>([["crops", 1], ["shop", 1], ["consignments", 4], ["sold", 30]]);
  const invalid = new HttpError(400, "INVALID_BODY", "世界行情分组格式不正确");
  if (!Array.isArray(input) || !input.length || input.length > 36) throw invalid;
  for (const part of input) {
    if (!part || typeof part !== "object" || "profile" in part || typeof part.period !== "string") throw invalid;
    const left = limits.get(part.channel);
    if (!left || (part.channel === "sold" && (typeof part.id !== "string" || !isConsignmentId(part.id)))) throw invalid;
    limits.set(part.channel, left - 1);
  }
  return input;
}

// 一次校验来源、限流和房主。各组独立返回回执，避免单项冲突导致其他已上架内容重发。
export const onRequestPost = (ctx: MarketContext): Promise<Response> => handle(async () => {
  const kv = await authorizeMarketWrite(ctx);
  const body = await readJsonBody(ctx.request) as Record<string, unknown> | null;
  const owner = normalizeProfile(body?.profile);
  if (!owner.ok) throw badRequest(owner.error);
  const profile = owner.value;
  if (!profile.uid || !profile.nick) throw new HttpError(400, "INVALID_FIELD", "请提供房主 UID 和昵称");
  const parts = checkParts(body?.parts);
  const at = Date.now();
  const crops = cropPeriod(at), shop = shopPeriod(at);
  const dirty = new Set<"crops" | "shop" | "consignments">();
  let catalog: ReturnType<typeof requireCatalog> | undefined;
  let directory: ReturnType<typeof consignmentLookup> | undefined;
  let sales: ReturnType<typeof worldSales> | undefined;

  async function publish(part: Part) {
    const { channel, period } = part;
    const current = channel === "crops" ? crops : shop;
    if (period !== current.period) throw new HttpError(409, "PERIOD_CHANGED", "行情周期已切换");
    if (channel === "sold") {
      const id = part.id as string;
      const markSold = await (sales ??= worldSales(kv, shop, profile.uid));
      await markSold(id);
      dirty.add("consignments");
      return { id, period, uid: profile.uid };
    }
    if (channel === "consignments") {
      const lookup = await (directory ??= consignmentLookup(ctx));
      const entries = await requireConsignmentEntries(part.entries, ctx, lookup);
      const listings = await publishKVConsignments(kv, shop, profile, entries, at);
      dirty.add(channel);
      return { listings: listings.map(({ id, period, profile, entry }) => ({ id, period, profile, entry })) };
    }

    const index = await (catalog ??= requireCatalog(ctx));
    let items;
    if (channel === "crops") {
      const entries = validateCropEntries(part.entries, index);
      if (!entries.ok) throw badRequest(entries.error);
      items = entries.value.map(({ cropId, price }) => ({ catalogId: cropId, price }));
    } else {
      const goods = validateShopItems(part.items, index, "world");
      if (!goods.ok) throw badRequest(goods.error);
      items = goods.value.map(({ itemId, inside }) => ({ catalogId: itemId, inside }));
    }
    const mode = channel === "shop" || part.confirmReplace === true ? "confirmed" : "interactive";
    const result = await writeKvRanked(kv, index, channel, current, { profile, at, items }, mode, "world");
    if ("conflicts" in result) throw new HttpError(409, "REPLACE_CONFIRM", "存在不同报价");
    dirty.add(channel);
    const { post } = result;
    const requested = new Set(items.map(item => item.catalogId));
    return { post: { profile: { uid: post.profile.uid }, period: post.period, ...("items" in post
      ? { items: post.items.filter(row => requested.has(row.itemId)) }
      : { entries: post.entries.filter(row => requested.has(row.cropId)) }) } };
  }

  const results = [];
  for (const part of parts) {
    try {
      results.push({ channel: part.channel, status: 201, ...await publish(part) });
    } catch (error) {
      results.push({ channel: part.channel, status: error instanceof HttpError ? error.status : 500 });
    }
  }
  await Promise.all([...dirty].map(channel => clearMarketView(ctx, channel, channel === "crops" ? crops.period : shop.period)));
  return json({ results });
});
