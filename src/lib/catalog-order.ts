import { inHomepageCodex } from "./codex-homepage";
import type { CatalogKind } from "./catalog-page";
import { load, type AppearanceItem, type FurnitureItem } from "./wiki";

// 分类顺序及每组前两项由实机顺序确认，使用物品 ID 避免译名变化影响排序。
const furnitureOrder = [
  ["起居", 2046, 2051],
  ["功能家具", 2049, 2047],
  ["硬装", 2074, 2073],
  ["装饰物", 2071, 2056],
  ["绿植", 2041, 2493],
  ["户外布设", 2052, 2040],
  ["其他", 1993, 2076],
] as const;

const appearanceOrder = [
  ["连体装", 60598, 60686],
  ["上装", 60682, 61474],
  ["下装", 60683, 61475],
  ["袜子", 60600, 60689],
  ["鞋子", 60599, 60685],
  ["饰品", 60595, 60596],
  ["头发", 60594, 60678],
  ["眉毛", 60624, 60625],
  ["眼睛", 60593, 60677],
  ["工具", 21505, 21506],
] as const;

const furnitureCategories = new Set<string>(furnitureOrder.map(([category]) => category));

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

interface CatalogItem {
  id: number;
  codexConfig?: string;
}

function orderCards<T extends CatalogItem>(kind: CatalogKind, items: T[], classify: (item: T) => string | undefined,
  order: ReadonlyArray<readonly [string, number, number]>) {
  const categoryRank = new Map(order.map(([category], index) => [category, index]));
  const confirmedItemRank = new Map(order.flatMap(([, first, second]) => [[first, 0], [second, 1]] as const));
  const cards = items.map((item) => {
    const category = classify(item);
    return {
      item, category, inCodex: inHomepageCodex(item.id, kind),
      categoryRank: categoryRank.get(category ?? "") ?? order.length,
      confirmedRank: confirmedItemRank.get(item.id) ?? 2,
      // codexConfig 为「配置行@偏移」，未核实实机位置的条目沿用配置行序。
      configRow: item.codexConfig ? Number.parseInt(item.codexConfig, 10) : Number.MAX_SAFE_INTEGER,
    };
  });
  cards.sort((a, b) => Number(b.inCodex) - Number(a.inCodex)
    || a.categoryRank - b.categoryRank || a.confirmedRank - b.confirmedRank
    || a.configRow - b.configRow || a.item.id - b.item.id);
  return cards.map(({ item, category, inCodex }) => ({ item, category, inCodex }));
}

export function furnitureCatalogCards() {
  return orderCards("furniture", load("furniture").items, furnitureCatalogCategory, furnitureOrder);
}

export function appearanceCatalogCards() {
  return orderCards("appearance", load("appearance").items, appearanceCatalogCategory, appearanceOrder);
}
