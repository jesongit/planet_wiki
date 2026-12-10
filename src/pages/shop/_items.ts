import { load } from "@/lib/wiki";

type Decor = { catalog: "furniture" | "appearance"; qualityRank?: number };
const items = new Map<number, { name: string; icon?: string; decor?: Decor }>();
function add(id: number | null, name: string, icon?: string, decor?: Decor) {
  if (id == null || !name?.trim()) return;
  const previous = items.get(id);
  items.set(id, { name: previous?.name || name, icon: previous?.icon || icon, decor: previous?.decor ?? decor });
}

// 在售商品以同 ID 的家具或服饰 decorQualityRank 为准；种子的收获品质不属于种子本身。
for (const item of load("furniture").items) {
  add(item.id, item.name, item.icon, { catalog: "furniture", qualityRank: item.decorQualityRank });
  add(item.cardId, item.cardName);
}
for (const [id, item] of Object.entries(load("materials"))) add(Number(id), item.name, item.icon);
for (const item of load("appearance").items) {
  add(item.id, item.name, item.icon, { catalog: "appearance", qualityRank: item.decorQualityRank });
}
for (const item of load("creatures")) add(item.id, item.name, item.icon);
for (const recipe of load("cooking")) {
  add(recipe.id, recipe.recipeItem);
  add(recipe.productId, recipe.name, recipe.icon);
}
const garden = load("gardening");
for (const item of garden.gathering) add(item.id, item.name, item.icon);
for (const crop of garden.crops) {
  add(crop.seedId, crop.seedName, crop.icon);
  for (const variant of crop.variants) {
    add(variant.plantId, variant.plantName);
    add(variant.fruitId, variant.fruitName, variant.icon);
  }
}
for (const flower of garden.flowers) {
  add(flower.plantId, flower.plantName, flower.icon);
  add(flower.materialId, flower.materialName);
  add(flower.budId, flower.budName);
}
for (const chain of garden.chains) {
  add(chain.seedId, chain.seedName, chain.icon);
  for (const stage of chain.stages) add(stage.id, stage.name);
}
for (const fertilizer of garden.fertilizers) add(fertilizer.itemId, fertilizer.name);

const shop = load("shop");
if (shop.itemFallbacks) {
  for (const [id, item] of Object.entries(shop.itemFallbacks)) add(Number(id), item.name, item.icon);
  const missing = new Set(shop.rows.filter(({ itemId }) => !items.has(itemId)).map(({ itemId }) => itemId));
  if (missing.size) throw new Error(`商店商品缺少名称：${[...missing].join("、")}`);
}

export function lookupItem(id: number) {
  return items.get(id);
}
