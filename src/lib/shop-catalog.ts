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

  const name = item.name.trim();
  products.set(key, {
    name,
    icon: item.icon,
    itemId,
    shelfId,
    shelf,
    href: item.decor ? catalogSearchHref(`/${item.decor.catalog}/`, name) : undefined,
    quality: itemQuality(item.decor?.qualityRank),
    price,
    rowIds: [rowId],
  });
}

// 杂货小物、缤纷园艺、服饰家居、星球建设、备忘所需。客户端用渲染顺序排列同 ID 的卡片。
const shelfOrder = [1, 6, 3, 4, 5];
export const shopProducts = [...products.values()].sort((a, b) =>
  a.itemId - b.itemId || shelfOrder.indexOf(a.shelfId) - shelfOrder.indexOf(b.shelfId)
);