import { creatureSizeLabel, creatureScoreLabel, shortRegion, shortHabitat, shortWeather } from "../../../../src/lib/wiki-pure.ts";
import { creatureQuality } from "../../../../src/lib/creature-quality.ts";
import { CREATURE_STAR_LEVELS, type CreatureStar } from "../../../../src/lib/journal-backup.ts";

export { creatureQuality, CREATURE_STAR_LEVELS, type CreatureStar };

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
  collect?: "all" | "done" | "missing";
};

export const creatureDisplayNumber = (animal: Creature) => animal.creatureDisplayNumber
  ? String(animal.creatureDisplayNumber.number).padStart(3, "0")
  : undefined;

export function filterCreatures(creatures: Creature[], filters: CreatureFilters, collected: Collected = () => false) {
  const terms = (filters.keyword ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const dimensions = (Object.keys(creatureDimensions) as CreatureDimension[]).filter(key => filters[key]);
  return creatures.filter(animal => {
    if (filters.collect === "done" && !collected(animal.id)) return false;
    if (filters.collect === "missing" && collected(animal.id)) return false;
    const search = [animal.name, animal.en, animal.id, creatureDisplayNumber(animal), animal.creatureDisplayNumber?.number]
      .join(" ").toLowerCase();
    if (!terms.every(term => search.includes(term))) return false;
    return dimensions.every(key => {
      const value = creatureDimensions[key].value(animal);
      if (key === "season" && creatureSeasons.includes(filters.season!) && /全年|任意/.test(value)) return true;
      return value.split("、").includes(filters[key]!);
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

export function nextCreatureStar(current: CreatureStar | 0, clicked: CreatureStar): CreatureStar {
  return current >= clicked ? CREATURE_STAR_LEVELS[clicked - 2] ?? 1 : clicked;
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
