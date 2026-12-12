import decorationData from "@/data/decoration.json";
import { inHomepageCodex } from "./codex-homepage";
import { codexSuiteId } from "./codex-order";
import { compareFilterOptions, furnitureCategoryOrder } from "./filter-config";
import { furnitureMaterialTags } from "./furniture-properties";
import { load, type AppearanceItem, type FurnitureItem } from "./wiki";

const furnitureCategories = new Set(furnitureCategoryOrder);
const dailyDecoration = decorationData.homeCategories["30075"];
const dailyDecorationIds = new Set(dailyDecoration.ids);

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

function catalogCards<T extends { id: number }, Category extends string | undefined>(
  kind: "furniture" | "appearance", items: T[], classify: (item: T) => Category,
) {
  return items.map((item) => ({
    item,
    category: classify(item),
    inCodex: inHomepageCodex(item.id, kind),
  }));
}

export function furnitureCatalogCards() {
  const codexById = new Map(load("codex").filter((row) => row.category === "furniture").map((row) => [row.id, row]));
  const cards = catalogCards("furniture", load("furniture").items, furnitureCatalogCategory).map((card) => {
    const entry = codexById.get(card.item.id);
    const { tag, tag2, furnitureDetails } = card.item;
    const [, subcategory = ""] = tag2.split(",");
    const subcategories = new Set([subcategory, ...tag.split(",")].map((value) => value.trim()).filter(Boolean));
    if (dailyDecorationIds.has(card.item.id)) subcategories.add(dailyDecoration.label);
    return {
      ...card,
      subcategory,
      filterValues: {
        subcategory: [...subcategories].join("、"),
        color: furnitureDetails?.defaultColorTags?.join("、") ?? "",
        material: furnitureMaterialTags(furnitureDetails).map((value) => value === "纸制" ? "纸质" : value).join("、"),
      },
      activity: Boolean(entry?.activityReference),
      points: entry?.fixedCollectionPoints?.points ?? -1,
    };
  });
  // 实机细分类按字符顺序排列。组内以图鉴积分为准，积分可能与卡片品质不同。
  return cards.sort((a, b) => Number(b.inCodex) - Number(a.inCodex)
    || compareFilterOptions("furniture", "category", a.category, b.category)
    || Number(b.activity) - Number(a.activity)
    || (a.subcategory < b.subcategory ? -1 : a.subcategory > b.subcategory ? 1 : 0)
    || b.points - a.points || a.item.id - b.item.id);
}

// 水生、陆地、海岸依次排列，各大类内按客户端表 96 字段 3 降序。
const creatureSuiteOrder = new Map([
  94007, 94004, 94009, 94003, 94001, 94005, 94006, 94010, 94011,
  94022, 94024, 94023, 94020, 94018, 94019, 94021, 94025,
  94016, 94014, 94012, 94013, 94015, 94017,
].map((id, index) => [id, index]));

export function creatureCatalogItems() {
  return load("creatures").map((item) => {
    const inCodex = inHomepageCodex(item.id, "creatures");
    const suite = inCodex ? codexSuiteId(item.id) : undefined;
    return { item, inCodex, rank: creatureSuiteOrder.get(suite ?? 0) ?? creatureSuiteOrder.size };
  }).sort((a, b) => Number(b.inCodex) - Number(a.inCodex)
    || a.rank - b.rank || a.item.id - b.item.id).map(({ item }) => item);
}

export function appearanceCatalogCards() {
  const pointsById = new Map(load("codex").flatMap(({ id, category, fixedCollectionPoints }) =>
    category === "appearance" && fixedCollectionPoints ? [[id, fixedCollectionPoints.points] as const] : []));
  return catalogCards("appearance", load("appearance").items, appearanceCatalogCategory)
    .sort((a, b) => Number(b.inCodex) - Number(a.inCodex)
      || compareFilterOptions("appearance", "category", a.category ?? "", b.category ?? "")
      || (pointsById.get(b.item.id) ?? -1) - (pointsById.get(a.item.id) ?? -1)
      || a.item.id - b.item.id);
}
