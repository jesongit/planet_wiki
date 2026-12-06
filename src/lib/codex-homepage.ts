import { codexSections } from "./navigation";
import { load } from "./wiki";
import { shopProducts } from "./shop-catalog";

export type CatalogSection = (typeof codexSections)[number][0];
type HomepageCategory = Exclude<CatalogSection, "crop-variants" | "flowers" | "shop"> | "plants";

const codex = load("codex");
const homepageRows = codex.filter((row) => !row.homepageExclusion);
const homepageById = new Map(homepageRows.map((row) => [row.id, row.category]));
const hasHomepageScope = homepageRows.length !== codex.length;

export function inHomepageCodex(id: number, category: HomepageCategory) {
  return !hasHomepageScope || homepageById.get(id) === category;
}

export function flowerInHomepageCodex({ materialId, source }: { materialId: number; source?: string }) {
  return hasHomepageScope ? inHomepageCodex(materialId, "plants") : Boolean(source?.trim());
}

/**
 * 「其他」= 图鉴「植物」中不属于作物产物、花卉花材的条目（树木、灌木、杂草、菇类等）
 * + 图鉴 category 为 materials 的采集材料（大类「杂物」）。
 */
export function homepageOtherIds(): Set<number> {
  const garden = load("gardening");
  const taken = new Set<number>([
    ...garden.crops.flatMap(({ variants }) => variants.map(({ fruitId }) => fruitId)),
    ...garden.flowers.map(({ materialId }) => materialId),
  ]);
  return new Set(homepageRows.filter((row) => (row.category === "plants" && !taken.has(row.id)) || row.category === "materials")
    .map((row) => row.id));
}

const HUB_SHORT_LABELS: Partial<Record<CatalogSection, string>> = {
  creatures: "生物",
  "crop-variants": "作物",
  flowers: "花卉",
  furniture: "家具",
  cooking: "菜肴",
  appearance: "服饰",
  materials: "其他",
};

export function homepageMetrics() {
  const garden = load("gardening");
  const crops = garden.crops.flatMap(({ variants }) => variants.filter(({ fruitId }) => inHomepageCodex(fruitId, "plants")));
  const flowers = garden.flowers.filter(flowerInHomepageCodex);
  const aliases = {
    "crop-variants": JSON.stringify(crops.map(({ plantId, fruitId }) => [plantId, "codex", fruitId])),
    flowers: JSON.stringify(flowers.map(({ plantId, materialId }) => [plantId, "codex", materialId])),
  };
  const ids = {
    creatures: load("creatures").filter((item) => inHomepageCodex(item.id, "creatures")).map((item) => item.id),
    "crop-variants": crops.map(({ plantId }) => plantId),
    flowers: flowers.map(({ plantId }) => plantId),
    furniture: load("furniture").items.filter((item) => inHomepageCodex(item.id, "furniture")).map((item) => item.id),
    cooking: load("cooking").filter((item) => inHomepageCodex(item.productId, "cooking")).map((item) => item.id),
    appearance: load("appearance").items.filter((item) => inHomepageCodex(item.id, "appearance")).map((item) => item.id),
    // 「其他」是图鉴计数（植物剩余项 + materials），与 /gathering/ 的卡片数无关
    materials: [...homepageOtherIds()],
  };
  return codexSections
    .filter((section) => section[0] !== "shop")
    .map(([category, label, href]) => ({
    category, label, href,
    // 图鉴按钮区（CodexHub）用的短标签；导航菜单用 codexSections 第 4 项（菜单显示名），完整名称为 label
    shortLabel: HUB_SHORT_LABELS[category] ?? label.replace(/图鉴$/, ""),
    key: category === "materials" ? "codex" : category,
    // 「其他」：按钮区只显示 /gathering/ 列表总数，不带收集进度/标记（不输出 data-ids）
    noProgress: category === "materials",
    total: ids[category].length,
    ids: ids[category].join(","),
    aliases: category === "crop-variants" || category === "flowers" ? aliases[category] : undefined,
  }));
}

export function codexHubEntries() {
  const metrics = new Map(homepageMetrics().map((entry) => [entry.category, entry]));
  return codexSections.map(([category, label, href, shortLabel]) => category === "shop"
    ? { category, label, href, shortLabel, key: category, noProgress: true, total: shopProducts.length, ids: undefined, aliases: undefined }
    : metrics.get(category)!);
}
