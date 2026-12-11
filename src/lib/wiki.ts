import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CatalogSource, SupplementalCatalogEntry, SupplementalCatalogKind } from "./supplemental-catalogs";
import type { IslandResources, StarseaMap } from "./starsea-travel";

type CookingRecipe = (typeof import("../../public/data/cooking.json"))[number] & {
  baseStamina?: { points: number; dataRevision: number };
  productQualityRank?: number;
};

type Evidence = unknown;
type FurnitureData = {
  sets: { id: number; name: string; en: string; desc: string; icon: string; decorQualityRank?: number;
    members: { id: number; name: string; en?: string; source?: string; desc?: string; icon?: string }[] }[];
};
// furniture.json 体积过大，TypeScript 会放弃推导并得到 any，因此按 scripts/client_data.py 的实际输出显式声明。
export interface FurnitureItem {
  id: number; name: string; en: string; tag: string; source: string; desc: string; icon: string; iconBig: string;
  craftable: boolean; cardId: number | null; cardName: string; group: string;
  mats: { id: number; name: string; qty: number; icon?: string | null }[];
  matsText: string; cardSource: string; prodSource: string; setId: number | null; setName: string;
  questSources: { taskId: number; chapterId: number; groupId: number; qty: number; evidence?: Evidence[] }[];
  tag2: string; rawTags: Record<string, string>; rewardGroupReference?: string; entityPaths?: string[];
  codexConfig?: string; clientEvidence?: Record<string, Evidence>; decorQualityRank?: number;
  furnitureDetails?: {
    defaultColorTags?: string[]; materialTags?: string[]; materialDisplayTags?: string[];
    materialDisplayTextKeys?: unknown; size?: { width: number; depth: number };
  };
  cardRewardGroupReference?: string; nameFromCard?: boolean; status?: string;
  neighborSources: { npcId: number; kind: string; sourceText: string }[];
  tvPage?: string; dyeConfigPath?: string; cardTvPage?: string;
}

type AppearanceData = typeof import("../../public/data/appearance.json");
export type AppearanceItem = AppearanceData["items"][number] & {
  decorQualityRank?: number;
  appearanceDetails?: { defaultColorTags?: string[]; materialTags?: string[]; styleTags?: string[] };
};

type GardeningData = typeof import("../../public/data/gardening.json");
export type GardenCrop = GardeningData["crops"][number] & {
  codexGrowth?: { maturityDays: number; harvestRounds: number; dataRevision: number };
};

type CreatureData = typeof import("../../public/data/creatures.json");
type Creature = CreatureData[number] & {
  codexSizeRange?: { minCm: number; maxCm: number; dataRevision: number };
  codexHabitat?: { zh: string; dataRevision: number; configCandidate?: boolean };
  codexStarScores?: { totals: number[]; dataRevision: number; rank?: number };
  galleryReferencedItemId?: number;
};

export function creatureSizeLabel(range: Creature["codexSizeRange"]) {
  return range ? `${range.minCm.toFixed(2)}–${range.maxCm.toFixed(2)} 厘米` : undefined;
}

export function creatureScoreLabel(scores: Creature["codexStarScores"]) {
  return scores?.totals.map((total, index) => `${index + 1} 星 ${total} 分`).join(" / ");
}

type Datasets = {
  achievements: typeof import("../../public/data/achievements.json");
  appearance: Omit<AppearanceData, "items" | "sets"> & {
    items: AppearanceItem[];
    sets: (AppearanceData["sets"][number] & { decorQualityRank?: number })[];
  };
  cooking: CookingRecipe[];
  "other-food-stamina": { id: number; name: string; points: number; dataRevision: number }[];
  shop: Omit<typeof import("../../public/data/shop.json"), "itemFallbacks"> & {
    itemFallbacks?: Record<string, { name: string; icon?: string }>;
  };
  /** 任务章节页已删除；quests.json 仅作数据层留档，供家具卡片与星海奇季页显示任务标题文字。 */
  quests: { chapters: unknown[]; tasks: { id: number; title: string | null; steps: { rewardGroupRef?: number[] }[];
    rewardGroups: { groupId?: number; items: { itemId: number; qty: number }[] }[] }[] };
  codex: {
    id: number; name: string; en: string; icon: string; category?: string | null; itemDescription?: string;
    decorQualityRank?: number;
    materialQualityRank?: number;
    homepageExclusion?: string;
    fixedCollectionPoints?: { points: number; dataRevision: number };
    fruitBaseStamina?: { points: number; dataRevision: number };
    creatureDisplayNumber?: { number: number; dataRevision: number };
    activityReference?: { id: number; type: string; names: string[] };
    snowfallMembership?: { kind: "suite" | "creature"; index: number | null };
    roadReferences?: { placement: { id: number }[]; shop: { id: number; trackerCondition?: string;
      trackerTask?: { taskId: number; requiredCompletions: number } | null;
      dailyShop?: { groupId: number; pages: { id: number }[] } }[] };
    acquisitionSources?: { id: number; text: string }[];
    researchPoolReferences?: { pools: { index: number; id: number; items: { itemId: number; name: string; quantity: number }[] }[] };
    appearanceUnlockCards?: { id: number; name: string; sources: { text: string }[]; rewardPools: { id: number }[];
      shopProducts: { id: number; groupId: number }[] }[];
    itemRewardPools?: { id: number }[];
    shopProducts?: { id: number; groupId: number; pages: { id: number; refresh: string }[];
      trackerRule?: { trackerId: number; taskId?: number; activityId?: number; itemName?: string;
        countRule?: { goal: number; itemId?: number; reason?: number; threshold?: number; counter?: string; trackerIds?: number[] } };
      secondaryTrackerRule?: { trackerId: number; goal: number } & (
        { kind: "taskStage"; taskId: number } | { kind: "finishTaskCount"; taskIds: number[] } |
        { kind: "activityClosed"; activityId: number } | { kind: "habitatRestored"; habitatId: number; habitat?: { name: string } }) }[];
    configuredSuite?: { id: number; name: string };
    configuredMembers?: { id: number; name: string; index: number | null }[];
    suiteReward?: { poolId: number; dataRevision: number; items: { itemId: number; name: string; quantity: number }[] };
    description: { zh: string | null } | null;
    scientific_name_text: { zh: string | null } | null;
    research_objectives: Record<string, { zh: string | null }>;
    season_images: { url: string }[];
  }[];
  creatures: Creature[];
  events: typeof import("../../public/data/events.json");
  furniture: Omit<FurnitureData, "items"> & { items: FurnitureItem[] };
  gardening: Omit<GardeningData, "crops" | "flowers"> & {
    crops: GardenCrop[];
    flowers: (GardeningData["flowers"][number] & { flowerQualityRank?: number })[];
  };
  meta: typeof import("../../public/data/meta.json");
  neighbors: typeof import("../../public/data/neighbors.json");
  world: typeof import("../../public/data/world.json");
  "starsea-travel": IslandResources[];
  "starsea-map": { maps: StarseaMap[]; islandTypes?: Record<number, string> };
  "tv-shopping": typeof import("../../public/data/tv-shopping.json");
  "design-card-icons": typeof import("../../public/data/design-card-icons.json");
  currencies: typeof import("../../public/data/currencies.json");
  "bazaar-shop": typeof import("../../public/data/bazaar-shop.json");
  actions: (typeof import("../../public/data/actions.json")[number] & { sources?: CatalogSource[] })[];
  materials: Record<string, { name: string; en: string; source: string; sourceDesc?: string; status?: string; icon: string }>;
  "recipe-ingredients": { _status: Record<string, string> } & Record<string,
    { itemId: number; name: string; icon: string }[] | Record<string, string>>;
} & Record<SupplementalCatalogKind, SupplementalCatalogEntry[]>;

const publicDir = join(process.cwd(), "public");
const cache: Partial<Datasets> = {};
export function load<K extends keyof Datasets>(name: K): Datasets[K] {
  const path = join(publicDir, "data", name + ".json");
  return (cache[name] ??= name === "codex" && !existsSync(path) ? [] : JSON.parse(readFileSync(path, "utf8")));
}

/** 任务 ID → 标题；仅供文字标签使用，不再生成 /quests/ 链接。 */
export const questTitles = new Map(load("quests").tasks.map(({ id, title }) => [id, title] as const));

export { asset } from "./asset-url";

export function avatar(id: number) {
  const neighbor = load("neighbors").find((entry) => entry.npcId === id);
  if (neighbor && "avatar" in neighbor) return neighbor.avatar || undefined;
  if ("clientData" in load("meta")) return undefined;
  const path = "assets/png/UISprite/Load/Social/Img_Common_Npc_Avatar" + String(id).padStart(4, "0") + ".png";
  return existsSync(join(publicDir, path)) ? path : undefined;
}

export function groups<T>(rows: T[], key: (row: T) => string) {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const group = key(row);
    if (!result.has(group)) result.set(group, []);
    result.get(group)!.push(row);
  }
  return [...result];
}

export function shortRegion(v: string) {
  if (!v) return "";
  return v.replace(/星屿特产$/, "") || v;
}

/** 生境显示：去掉「（按键名释义）」这类仅含注释名的括号片段 */
export function shortHabitat(v: string) {
  if (!v) return "";
  return v.replace(/\s*[（(]\s*按键名释义\s*[）)]/g, "");
}

export function shortWeather(v: string) {
  if (!v) return "";
  return v === "任意天气" ? "任意" : v;
}

export function shortAppliance(v: string) {
  if (!v) return "";
  return v === "通用厨具" ? "通用" : v;
}

export function shortTypeCn(v: string) {
  if (!v) return "";
  if (v === "常规菜谱") return "常规";
  if (v === "初始自带") return "初始";
  return v;
}

export const faq = (entries: { question: string; answer: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: entries.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
});
