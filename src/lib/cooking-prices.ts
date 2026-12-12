import priceData from "@/data/cooking-prices.json" with { type: "json" };
import { load } from "./wiki";

// 商店按实际食材 ID 匹配，不把种子、组合商品或多来源材料当作必购物品。
export function ingredientPrices(
  buyback: Readonly<Record<number, number>>,
  materials: Record<string, { source: string }>,
  rows: readonly { itemId: number; rawField10: number }[],
) {
  const prices: Record<number, number | undefined> = { ...buyback };
  const shopOnly = new Set<number>();
  for (const [id, material] of Object.entries(materials)) {
    if (material.source !== "格连商店购买") continue;
    const itemId = Number(id);
    shopOnly.add(itemId);
    // 没有可靠售价时保留未知，不能按收购价低估成本。
    delete prices[itemId];
  }
  for (const { itemId, rawField10: price } of rows) {
    if (shopOnly.has(itemId) && price > 0 && price < (prices[itemId] ?? Infinity)) prices[itemId] = price;
  }
  return prices;
}

export const cookingPrices = {
  ...priceData,
  source: { ...priceData.source, shopOnly: "ed-672 field 10" },
  ingredientBuyback: priceData.ingredientPrices,
  ingredientPrices: ingredientPrices(priceData.ingredientPrices, load("materials"), load("shop").rows),
};
