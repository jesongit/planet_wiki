import { inHomepageCodex } from "./codex-homepage";
import type { CatalogKind } from "./catalog-page";
import { load, type AppearanceItem, type FurnitureItem } from "./wiki";

const furnitureCategories = new Set(["起居", "功能家具", "硬装", "装饰物", "绿植", "户外布设", "其他"]);

export function furnitureCatalogCategory({ tag2, group }: FurnitureItem) {
  const primaryTag = tag2.split(",")[0];
  if (furnitureCategories.has(primaryTag)) return primaryTag;
  return group === "地板与墙面" ? "硬装" : "其他";
}

export function appearanceCatalogCategory({ tag2, tag, category }: AppearanceItem) {
  const primaryTag = tag2.split(",")[0];
  switch (primaryTag) {
    case "连体装": case "上装": case "下装": case "袜子": case "鞋子": case "眼睛": case "眉毛":
      return primaryTag;
    case "发型": case "发型解锁卡":
      return "头发";
    case "眼睛解锁卡": case "瞳色解锁卡":
      return "眼睛";
    case "面饰":
      return "饰品";
  }
  if (category === "饰品手持" || category === "头饰帽饰") return "饰品";
  if (category === "工具皮肤") return "工具";
  if (tag === "眉毛") return "眉毛";
  // 补充条目的肤色标签没有对应的图鉴分类。
  return undefined;
}

function orderCards<T extends { id: number }>(kind: CatalogKind, items: T[], classify: (item: T) => string | undefined) {
  return items.map((item) => ({
    item,
    category: classify(item),
    inCodex: inHomepageCodex(item.id, kind),
  })).sort((a, b) => Number(b.inCodex) - Number(a.inCodex) || a.item.id - b.item.id);
}

export function furnitureCatalogCards() {
  return orderCards("furniture", load("furniture").items, furnitureCatalogCategory);
}

export function appearanceCatalogCards() {
  return orderCards("appearance", load("appearance").items, appearanceCatalogCategory);
}
