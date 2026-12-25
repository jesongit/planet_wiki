import { creatureSizeLabel, creatureScoreLabel, shortRegion, shortHabitat, shortWeather } from "../../../../src/lib/wiki-pure.ts";
import { creatureQuality } from "../../../../src/lib/creature-quality.ts";
import { facetMatches } from "./filters.ts";
import { matchesTerms, searchTerms } from "./search.ts";
export { creatureQuality };

type CreatureData = (typeof import("../../../../public/data/creatures.json"))[number];
type CodexRow = (ReturnType<typeof import("../../../../src/lib/wiki.ts").load<"codex">>)[number];

export type Creature = CreatureData & {
  codexSizeRange?: { minCm: number; maxCm: number; dataRevision: number };
  codexHabitat?: { zh: string; dataRevision: number; configCandidate?: boolean };
  codexStarScores?: { totals: number[]; dataRevision: number; rank?: number };
  galleryReferencedItemId?: number;
  creatureDisplayNumber?: { number: number; dataRevision: number };
  inHomepageCodex: boolean;
  codexFacts?: CreatureCodexFacts;
};

export interface CreatureCodexFacts {
  specs: [string, string][];
  objectives: string[];
  milestones: string[];
  researchPools: string[];
}

export { creatureSizeLabel, creatureScoreLabel, shortRegion, shortHabitat, shortWeather };

export const creatureSeasons = ["春季", "夏季", "秋季", "冬季"];

export const creatureDimensions = {
  category: { label: "分类", value: (a: Creature) => a.cat },
  quality: { label: "品质", value: (a: Creature) => creatureQuality(a.codexStarScores)?.label ?? "" },
  region: { label: "地区", value: (a: Creature) => a.region, format: shortRegion },
  time: { label: "时段", value: (a: Creature) => a.time },
  weather: { label: "天气", value: (a: Creature) => a.weather, format: shortWeather },
  season: { label: "季节", value: (a: Creature) => a.season },
};

type CreatureDimension = keyof typeof creatureDimensions;
type Collected = (id: number) => boolean;
type CreatureFilters = Partial<Record<CreatureDimension, string>> & {
  keyword?: string;
  collect?: string;
  // 星级按手账标记进度筛选：1/2/3 星，3 星含焕彩，4 仅焕彩。
  creatureStar?: string;
};

export const creatureDisplayNumber = (animal: Creature) => animal.creatureDisplayNumber
  ? String(animal.creatureDisplayNumber.number).padStart(3, "0")
  : undefined;

// 3 星选项同时覆盖焕彩（焕彩积分按三星计），「4」只筛焕彩。
export function creatureStarMatches(want: string, star: number) {
  return want === "3" ? star === 3 || star === 4 : star === Number(want);
}

export function filterCreatures(
  creatures: Creature[], filters: CreatureFilters, collected: Collected = () => false,
  starOf: (id: number) => number = () => 0,
) {
  const terms = searchTerms(filters.keyword ?? "");
  const dimensions = (Object.keys(creatureDimensions) as CreatureDimension[]).filter(key => filters[key]);
  return creatures.filter(animal => {
    if (filters.collect && !facetMatches(filters.collect, collected(animal.id) ? "done" : "missing")) return false;
    if (filters.creatureStar && !filters.creatureStar.split("、").filter(Boolean)
      .some(want => creatureStarMatches(want, starOf(animal.id)))) return false;
    if (!matchesTerms(terms, animal.name, animal.en, animal.id, creatureDisplayNumber(animal), animal.creatureDisplayNumber?.number)) return false;
    return dimensions.every(key => {
      const value = creatureDimensions[key].value(animal);
      if (key === "season" && /全年|任意/.test(value)) return facetMatches(filters.season, creatureSeasons);
      return facetMatches(filters[key], value);
    });
  });
}

export type CreatureSort = "id" | "name" | "quality" | "missing";

export function sortCreatures(
  creatures: Creature[],
  field: CreatureSort = "id",
  direction: "asc" | "desc" = field === "quality" ? "desc" : "asc",
  collected: Collected = () => false,
) {
  const qualityRank = (animal: Creature) =>
    creatureQuality(animal.codexStarScores) ? animal.codexStarScores!.rank! : -1;
  const compare = {
    id: (a: Creature, b: Creature) => Number(b.inHomepageCodex) - Number(a.inHomepageCodex) || a.id - b.id,
    name: (a: Creature, b: Creature) => a.name.localeCompare(b.name, "zh-CN"),
    quality: (a: Creature, b: Creature) => qualityRank(a) - qualityRank(b),
    missing: (a: Creature, b: Creature) => Number(collected(a.id)) - Number(collected(b.id)),
  }[field];
  const sign = direction === "asc" ? 1 : -1;
  return [...creatures].sort((a, b) => sign * compare(a, b) || a.id - b.id);
}

export function creatureListTags(animal: Creature) {
  return [
    animal.region !== "全地区" && shortRegion(animal.region),
    shortHabitat(animal.habitat),
    animal.time !== "全天" && animal.time,
    animal.weather !== "任意天气" && shortWeather(animal.weather),
    !/全年|任意|未知/.test(animal.season) && animal.season,
  ].filter(Boolean) as string[];
}

export function creatureSpecs(animal: Creature): [string, string][] {
  const specs: [string, string | undefined][] = [
    ["图鉴品质", creatureQuality(animal.codexStarScores)?.label],
    ["各星级累计收藏积分", creatureScoreLabel(animal.codexStarScores)],
    ["图鉴体长范围", creatureSizeLabel(animal.codexSizeRange)],
    ["所属地区", shortRegion(animal.region) || "全地区"],
    ["栖息生境", shortHabitat(animal.habitat) || "—"],
    [animal.codexHabitat?.configCandidate ? "图鉴出没地（配置推定）" : "图鉴出没地", animal.codexHabitat?.zh],
    ["出没时段", animal.time || "全天"],
    ["天气要求", shortWeather(animal.weather) || "任意"],
    ["季节要求", animal.season || "全年"],
    ["捕捉方式", animal.method || animal.source || "—"],
  ];
  return specs.filter((row): row is [string, string] => Boolean(row[1]));
}

export function creatureDetail(animal: Creature, creatures: Creature[]) {
  const fromCodex = animal.exhibitionSource === "codexDescription";
  const exhibition = fromCodex ? animal.codex?.description?.zh : animal.exhibitionText;
  const relatedIds = Array.isArray(animal.relatedExhibitionId) ? animal.relatedExhibitionId : [animal.relatedExhibitionId];
  return {
    tags: [animal.cat, animal.time, shortWeather(animal.weather), animal.season].filter(Boolean),
    exhibition: animal.exhibitionSource ? exhibition : undefined,
    exhibitionTitle: fromCodex ? "拾光描述" : "展陈手记",
    scientificName: animal.codex?.scientific_name_text?.zh,
    itemDescription: !animal.desc && !exhibition ? animal.codex?.itemDescription : undefined,
    galleryTitle: animal.galleryReferencedItemId ? "展陈配置引用图" : "图鉴实景留念",
    related: creatures.filter(({ id }) => relatedIds.includes(id)),
  };
}

export const codexResearchNote = "条件数字来自客户端配置文案。实际目标和完成进度以游戏内课题记录为准。";

export function creatureCodexFacts(row: CodexRow): CreatureCodexFacts {
  const texts = (keys: number[]) => keys.map(key => row.research_objectives[key]?.zh)
    .filter((text): text is string => Boolean(text));
  const activity = row.activityReference;
  const season = row.snowfallMembership;
  const specs: [string, string | undefined][] = [
    ["配置展示编号", row.creatureDisplayNumber && String(row.creatureDisplayNumber.number).padStart(3, "0")],
    ["配置收藏积分", row.fixedCollectionPoints && String(row.fixedCollectionPoints.points)],
    ["季节归属", season && (season.kind === "suite" ? "沐雪季 · 生物套组" : `沐雪季 · 生物 · 序号 ${season.index}`)],
    ["关联卡池", activity && `${[...new Set(activity.names.filter(Boolean))].join(" / ") || activity.type} · ${activity.id}`],
    ["获取方式", [...new Set(row.acquisitionSources?.map(({ text }) => text))].join("；")],
    ["物品所属奖励池", [...new Set(row.itemRewardPools?.map(({ id }) => id))].join("、")],
    ["所属套组", row.configuredSuite?.name],
  ];
  return {
    specs: specs.filter((entry): entry is [string, string] => Boolean(entry[1])),
    objectives: texts([7, 8, 9]),
    milestones: texts([13, 14, 15]),
    researchPools: (row.researchPoolReferences?.pools ?? []).map(({ index, id, items }) =>
      `索引 ${index} · 奖励池 ${id}（${items.map(({ itemId, name, quantity }) => `${name || itemId} ×${quantity}`).join("、")}）`),
  };
}
