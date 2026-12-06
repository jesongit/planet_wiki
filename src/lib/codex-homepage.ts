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

const fixedScores = new Map(homepageRows.flatMap(({ id, fixedCollectionPoints }) =>
  fixedCollectionPoints ? [[id, fixedCollectionPoints.points] as const] : []));

export function homepageMetrics() {
  const garden = load("gardening");
  const creatures = load("creatures").filter(({ id }) => inHomepageCodex(id, "creatures"));
  const sameIds = (ids: Iterable<number>) => Array.from(ids, (id) => [id, id] as const);
  const members = {
    creatures: sameIds(creatures.map(({ id }) => id)),
    "crop-variants": garden.crops.flatMap(({ variants }) => variants
      .filter(({ fruitId }) => inHomepageCodex(fruitId, "plants"))
      .map(({ plantId, fruitId }) => [plantId, fruitId] as const)),
    flowers: garden.flowers.filter(flowerInHomepageCodex).map(({ plantId, materialId }) => [plantId, materialId] as const),
    cooking: load("cooking").filter(({ productId }) => inHomepageCodex(productId, "cooking"))
      .map(({ id, productId }) => [id, productId] as const),
    furniture: sameIds(load("furniture").items.filter(({ id }) => inHomepageCodex(id, "furniture")).map(({ id }) => id)),
    appearance: sameIds(load("appearance").items.filter(({ id }) => inHomepageCodex(id, "appearance")).map(({ id }) => id)),
    materials: sameIds(homepageOtherIds()),
  };
  const starScores = new Map(creatures.map(({ id, codexStarScores }) => [id, codexStarScores?.totals]));

  return codexSections.filter((section) => section[0] !== "shop").map(([category, label, href]) => {
    const rows = members[category];
    const scores = Object.fromEntries(rows.flatMap(([id, codexId]) => {
      const points = category === "creatures" ? starScores.get(id) : fixedScores.get(codexId);
      return points === undefined ? [] : [[id, points] as const];
    }));
    return {
      category, label, href,
      shortLabel: HUB_SHORT_LABELS[category] ?? label.replace(/图鉴$/, ""),
      key: category === "materials" ? "codex" : category,
      total: rows.length,
      ids: rows.map(([id]) => id).join(","),
      aliases: category === "crop-variants" || category === "flowers"
        ? JSON.stringify(rows.map(([id, codexId]) => [id, "codex", codexId])) : undefined,
      scores: JSON.stringify(scores),
    };
  });
}

export function codexHubEntries() {
  const metrics = new Map(homepageMetrics().map((entry) => [entry.category, entry]));
  return codexSections.map(([category, label, href, shortLabel]) => category === "shop"
    ? { category, label, href, shortLabel, key: category, total: shopProducts.length, ids: undefined, aliases: undefined, scores: undefined }
    : metrics.get(category)!);
}
