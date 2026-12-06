import { lookupItem } from "../pages/shop/_items";
import { itemQuality } from "./catalog-quality";
import { catalogSearchHref } from "./catalog-search";
import { load } from "./wiki";

interface ShopProduct {
  itemId: number;
  shelfId: number;
  shelf: string;
  name: string;
  icon?: string;
  href?: string;
  quality: ReturnType<typeof itemQuality>;
  price: number;
  rowIds: number[];
}

const { tabs, groups, rows } = load("shop");
const shelfById = new Map(tabs.map(({ id, title }) => [id, title]));
const shelfIdByGroup = new Map(groups.map(({ id, tabId }) => [id, tabId]));
export const shopShelfTabs = Object.fromEntries(shelfById);

// 按在售 itemId 核对各数据集：furniture / appearance 的 decorQualityRank 可直接匹配商品。
// materials 没有商品品质字段，codex 中的 materialQualityRank 也没有命中在售材料。
// gardening 中命中的是种子和生长链，qualityTiers 描述收获配置；有 rankCode / formCode 的作物产物、
// 带 flowerQualityRank 的花卉，以及 cooking 的菜谱 / 菜品、creatures 的生物都没有命中在售 ID。
const furniture = new Map(load("furniture").items.map((item) => [item.id, item]));
const appearance = new Map(load("appearance").items.map((item) => [item.id, item]));
const products = new Map<string, ShopProduct>();

for (const { rowId, groupId, itemId, rawField10: price } of rows) {
  const shelfId = shelfIdByGroup.get(groupId);
  if (shelfId === undefined) continue;
  const shelf = shelfById.get(shelfId);
  const item = lookupItem(itemId);
  if (!shelf || !item?.name.trim()) continue;

  const key = `${itemId}:${shelfId}`;
  const existing = products.get(key);
  if (existing) {
    // 同货架合并商品，保留所有旧行锚点，并取最低非零参考价。
    existing.rowIds.push(rowId);
    if (price !== 0 && (existing.price === 0 || price < existing.price)) existing.price = price;
    continue;
  }

  const furnishing = furniture.get(itemId);
  const outfit = appearance.get(itemId);
  const catalog = furnishing ? "furniture" : outfit ? "appearance" : undefined;
  products.set(key, {
    ...item,
    name: item.name.trim(),
    itemId,
    shelfId,
    shelf,
    href: catalog ? catalogSearchHref(`/${catalog}/`, item.name.trim()) : undefined,
    quality: itemQuality((furnishing ?? outfit)?.decorQualityRank),
    price,
    rowIds: [rowId],
  });
}

// 杂货小物、缤纷园艺、服饰家居、星球建设、备忘所需。客户端用渲染顺序排列同 ID 的卡片。
const shelfOrder = [1, 6, 3, 4, 5];
export const shopProducts = [...products.values()].sort((a, b) =>
  a.itemId - b.itemId || shelfOrder.indexOf(a.shelfId) - shelfOrder.indexOf(b.shelfId)
);