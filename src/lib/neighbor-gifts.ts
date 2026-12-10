import { catalogSearchHref } from "./catalog-search";
import { load } from "./wiki";

const appearance = load("appearance").items;
const appearanceNames = new Set(appearance.map(({ name }) => name));
const garden = load("gardening");
const recipeIdsByProduct = new Map(load("cooking").map(({ id, productId }) => [productId, id]));
const catalogs = new Map<number, string>();
for (const [path, ids] of [
  ["/furniture/", load("furniture").items.map(({ id }) => id)],
  ["/appearance/", appearance.map(({ id }) => id)],
  ["/creatures/", load("creatures").map(({ id }) => id)],
  ["/cooking/", recipeIdsByProduct.keys()],
  ["/gardening/crops/", garden.crops.flatMap(({ variants }) => variants.map(({ fruitId }) => fruitId))],
  ["/gardening/flowers/", garden.flowers.flatMap(({ plantId, budId, materialId }) => [plantId, budId, materialId])],
  ["/gardening/chains/", garden.chains.map(({ seedId }) => seedId)],
  ["/gathering/", garden.gathering.map(({ id }) => id)],
] as const) {
  for (const id of ids) {
    if (id != null && !catalogs.has(id)) catalogs.set(id, path);
  }
}

export function neighborGiftHref({ id, name }: { id: number; name: string }) {
  // 送礼配置引用服饰物品 ID，服饰图鉴有时使用穿戴条目 ID。
  const path = catalogs.get(id) ?? (appearanceNames.has(name) ? "/appearance/" : undefined);
  if (path === "/cooking/") return `/cooking/#recipe-${recipeIdsByProduct.get(id)}`;
  return path && catalogSearchHref(path, name);
}

export const giftPreferences = [
  { key: "like", label: "偏爱礼物", tone: "tag-green" },
  { key: "dislike", label: "反感礼物", tone: "tag-red" },
] as const;
