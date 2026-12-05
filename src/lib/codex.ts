import { catalogPageHref, catalogPageSize, prepareCatalogSections, type CatalogKind } from "./catalog-page";
import { appearanceProperties } from "./appearance-properties";
import { furnitureProperties } from "./furniture-properties";
import { cropQuality, itemQuality, recipeQuality } from "./catalog-quality";
import { creatureQuality } from "./creature-quality";
import { flowerQuality } from "./flower-quality";
import { asset, creatureScoreLabel, creatureSizeLabel, groups, load } from "./wiki";

export const codexCategories = [
  ["creatures", "生物"], ["plants", "植物"], ["cooking", "菜肴"],
  ["furniture", "家具"], ["appearance", "服饰"], ["materials", "杂物"], ["unclassified", "未分类"],
] as const;

type CodexCategory = (typeof codexCategories)[number][0];

const homepageExclusionLabels: Record<string, string> = {
  package_separate: "套组单列",
  muxue_season: "沐雪季收藏",
  fruit_king_variant: "果王预览变体",
  omit_F24: "活动口径（复算）",
  omit_F25: "卡池口径（复算）",
  absent_from_other_screenshot: "未见于实机家具「其他」页",
};
type Detail = {
  href?: string;
  linkLabel?: string;
  fields?: [string, string | number | null | undefined][];
  suiteLinks?: Record<string, { id: number; name: string; icon?: string }[]>;
  craftingMaterials?: { id?: number; name: string }[];
  recipeIngredients?: { id?: number; name: string }[];
  recipeOptionsHref?: string;
  craftingUses?: { id: number; name: string }[];
  exhibitionImageReference?: { id: number; name: string };
  suiteRewards?: { id?: number; name: string }[];
};

export interface CodexEntry {
  id: number;
  title: string;
  en?: string;
  category: CodexCategory;
  sciName?: string;
  description?: string;
  itemDescription?: string;
  objectives?: string[];
  milestones?: string[];
  images?: string[];
  icon?: string;
  quality?: ReturnType<typeof itemQuality>;
  homepageExclusion?: string;
  detail?: Detail;
  /** 拾光页条目正文顶部的商店标签数据；仅在有页签或每日刷新货架时输出（键省略以控制 payload 体积）。 */
  shopTags?: { tabs?: string[]; dailyPages?: number[] };
}

/** 单个物品的拾光属性：只在有归属卡片/详情页的条目上出现，由对应页面渲染。 */
export interface CodexFact {
  id: number;
  points?: number;
  displayNumber?: string;
  sources: string[];
  objectives: string[];
  milestones: string[];
  /** 研究配置引用的奖励池，格式「索引 n · 奖励池 id（物品 ×数量…）」。 */
  researchPools: string[];
  /** 套组条目的拾光 ID 与名称（仅作文字标签展示）。 */
  suite?: { id: number; name: string };
  itemRewardPools: number[];
  activity?: string;
  snowfall?: string;
  /** 同号商店商品的配置字段（商品、页面、每日刷新、条件、页签）。 */
  shop: [string, string][];
  /** 道路商品配置字段。 */
  road: [string, string][];
  /** 格连商店所在页签（去重），用于「格连商店购买」标签的悬浮提示。 */
  shopTabs: string[];
  /** 每日刷新货架所在的商店页号（去重、升序），用于「每日刷新」标签的悬浮提示。 */
  dailyShopPages: number[];
  /** 每日刷新的商品 ID（去重），仅作是否有每日刷新的判断，不进入悬浮文案。 */
  dailyShopProducts: number[];
  /** 拾光页不再展示、原样下放的其它字段。 */
  extra: [string, string][];
}

type Field = [string, string | number | null | undefined];

// 这些字段已由归属页渲染，拾光详情对有归属页的条目不再重复展示。
const shopFieldLabels = new Set(["同号商店商品（配置）", "商品所属商店页面（配置）", "每日刷新商品（配置）",
  "商品关联任务条件（配置）", "商品关联活动条件（配置）", "商品关联计数条件（配置）", "商品次级追踪器（配置）", "格连商店页签（配置）"]);
const roadFieldLabels = new Set(["道路商品上架条件（配置）", "道路铺设配置", "道路商店配置"]);
const movedFieldLabels = new Set(["研究配置引用的奖励池", "配置收藏积分", "配置展示编号", "关联卡池（配置）", "关联活动（配置）",
  "季节归属（配置）", "获取方式（配置）"]);
const ownedFieldLabels = new Set([
  "类型", "栖息生境", "图鉴出没地", "图鉴出没地（配置推定）", "所属地区", "出没时段", "天气要求", "季节要求", "捕捉方式",
  "图鉴体长范围", "各星级累计收藏积分", "展陈手记", "展陈手记（多种生物共用）", "展陈配图引用（配置）",
  "分类", "来源", "种子", "对应作物株", "作物形态", "图鉴成熟周期", "图鉴收获茬数", "教程初次结果", "对应花株", "对应花苞", "所属套装",
  // 菜谱详情页已有厨具、基础力气、效果与食材组合
  "厨具", "基础恢复力气", "菜谱效果（配置）", "菜谱食材候选（Wiki 索引）", "菜谱食材标签槽（配置）", "菜谱固定食材槽（配置）", "菜谱指定食材（配置清单）",
]);

/** 只有紧凑卡片、没有独立详情页的分类：冗长的商店/道路条件仍留在拾光页，避免无处可看。 */
const catalogOnlyCategories = new Set(["furniture", "appearance"]);

let cachedEntries: CodexEntry[] | undefined;
const cachedFacts = new Map<number, CodexFact>();
// 货组 ID → 格连商店页签名，loadCodexEntries 初始化后供 splitOwnedFields 使用。
let shopTabByGroup = new Map<number, string>();
// 这两条不再平铺为 kv，改由 CodexFacts.astro / codex-page.ts 渲染成「格连商店购买」「每日刷新」标签。
const shopTagFieldLabels = new Set(["格连商店页签（配置）", "每日刷新商品（配置）"]);

type CodexItem = (ReturnType<typeof load<"codex">>)[number];

/** 商店标签的结构化来源：同号商店商品与道路商店两处合并去重（原始字符串仍保留在 fact.shop / fact.road）。 */
function shopTagData(item: CodexItem) {
  const shopProducts = [
    ...(item.shopProducts ?? []).flatMap(({ id: productId, groupId, pages }) => ({
      productId,
      tabs: shopTabByGroup.get(groupId) ?? [],
      dailyPages: pages.filter(({ refresh }) => refresh === "STORE_PAGE_DAILY_REFRESH").map(({ id: pageId }) => pageId),
    })),
    ...(item.roadReferences?.shop ?? []).flatMap(({ id: productId, dailyShop }) => ({
      productId,
      tabs: [] as string[],
      dailyPages: dailyShop ? dailyShop.pages.map(({ id: pageId }) => pageId) : [],
    })),
  ];
  return {
    tabs: [...new Set(shopProducts.flatMap(({ tabs }) => tabs))],
    dailyPages: [...new Set(shopProducts.flatMap(({ dailyPages }) => dailyPages))].sort((a, b) => a - b),
    dailyProducts: [...new Set(shopProducts.filter(({ dailyPages }) => dailyPages.length > 0).map(({ productId }) => productId))],
  };
}

export const codexHasDaily = (f: CodexFact) => f.dailyShopPages.length > 0 || f.dailyShopProducts.length > 0;

/** 商店标签的悬浮文案：所在页签 + 每日刷新货架页号，多行；紧凑卡片与详情形式共用。 */
export const codexShopTitle = (f: CodexFact) => [
  ...f.shopTabs.map((tab) => `所在页签：${tab}`),
  codexHasDaily(f) ? (f.dailyShopPages.length ? `每日刷新货架 · 商店页 ${f.dailyShopPages.join("、")}` : "每日刷新货架") : null,
].filter((line): line is string => Boolean(line)).join("\n");

/** 按 id 取单个物品的拾光属性；没有归属页或没有配置时返回 undefined。 */
export function loadCodexFacts(): ReadonlyMap<number, CodexFact> {
  loadCodexEntries();
  return cachedFacts;
}

export function splitOwnedFields(id: number, fields: Field[], item: CodexItem, keepShop = false) {
  const fact: CodexFact = { id, sources: [], objectives: [], milestones: [], researchPools: [], itemRewardPools: [], shop: [], road: [], extra: [], shopTabs: [], dailyShopPages: [], dailyShopProducts: [] };
  const kept: Field[] = [];
  const tags = shopTagData(item);
  fact.shopTabs = tags.tabs;
  fact.dailyShopPages = tags.dailyPages;
  fact.dailyShopProducts = tags.dailyProducts;
  for (const field of fields) {
    const [label, value] = field;
    const shopOrRoad = shopFieldLabels.has(label) || roadFieldLabels.has(label);
    if (!movedFieldLabels.has(label) && !ownedFieldLabels.has(label) && !shopOrRoad) {
      kept.push(field);
      continue;
    }
    const text = String(value ?? "");
    if (shopFieldLabels.has(label)) fact.shop.push([label, text]);
    else if (roadFieldLabels.has(label)) fact.road.push([label, text]);
    else fact.extra.push([label, text]);
    // 「格连商店页签」「每日刷新商品」改用标签渲染，任何页面都不再平铺为 kv。
    if (shopOrRoad && keepShop && !shopTagFieldLabels.has(label)) kept.push(field);
  }
  fact.points = item.fixedCollectionPoints?.points;
  fact.displayNumber = item.creatureDisplayNumber ? String(item.creatureDisplayNumber.number).padStart(3, "0") : undefined;
  fact.sources = [...new Set((item.acquisitionSources ?? []).map(({ text }) => text))];
  fact.suite = item.configuredSuite ? { id: item.configuredSuite.id, name: item.configuredSuite.name } : undefined;
  fact.itemRewardPools = [...new Set((item.itemRewardPools ?? []).map(({ id: pool }) => pool))];
  if (item.activityReference) {
    const { id: activityId, type, names } = item.activityReference;
    fact.activity = `${[...new Set(names.filter(Boolean))].join(" / ") || type} · ${activityId}`;
  }
  if (item.snowfallMembership) {
    fact.snowfall = item.snowfallMembership.kind === "suite" ? "沐雪季 · 生物套组" : `沐雪季 · 生物 · 序号 ${item.snowfallMembership.index}`;
  }
  const texts = (keys: string[]) => keys.map((key) => item.research_objectives[key]?.zh).filter((value): value is string => Boolean(value));
  fact.objectives = texts(["7", "8", "9"]);
  fact.milestones = texts(["13", "14", "15"]);
  fact.researchPools = (item.researchPoolReferences?.pools ?? []).map(({ index, id: poolId, items }) =>
    `索引 ${index} · 奖励池 ${poolId}（${items.map(({ itemId, name, quantity }) => `${name || itemId} ×${quantity}`).join("、")}）`);
  cachedFacts.set(id, fact);
  return kept;
}

function catalogLinks<T extends { id: number }>(items: T[], kind: CatalogKind, grouping: (item: T) => string) {
  const rows = prepareCatalogSections(groups(items, grouping), "all").flatMap(({ rows }) => rows);
  return new Map(rows.map(({ id }, index) => [id, `${catalogPageHref(kind, Math.floor(index / catalogPageSize) + 1)}#item-${id}`]));
}

export function loadCodexEntries(): CodexEntry[] {
  if (cachedEntries) return cachedEntries;
  const details = new Map<number, Detail>();
  const categoryById = new Map<number, CodexCategory>();
  const assign = (id: number, category: CodexCategory, detail: Detail) => {
    details.set(id, detail);
    categoryById.set(id, category);
  };
  const categories = new Set<string>(codexCategories.map(([key]) => key));
  const furniture = load("furniture");
  const appearance = load("appearance");
  const gardening = load("gardening");
  const shop = load("shop");
  shopTabByGroup = new Map(shop.tabs.flatMap(({ title, groupIds }) =>
    groupIds.map((groupId) => [groupId, title] as const)));
  const shopTaskConditions = new Map<number, { taskId: number; completion: boolean; trackerId: number }>();
  for (const condition of shop.conditions) {
    const { rowId, field, type, counterType, conditionTree, parameterRaw, trackerId, goals } = condition;
    if (field !== 17 || type !== "SHOP_SALE_CONDITION_TRACKER_GOAL_DONE" ||
        parameterRaw !== `${trackerId},0` || goals?.[0] !== 1) continue;
    const completion = counterType === "finishTaskCount";
    const taskIds = conditionTree?.finishTaskCount?.taskIds;
    const taskId = completion && taskIds?.length === 1 ? taskIds[0]
      : counterType === "taskStage" ? conditionTree?.taskStage?.taskId : undefined;
    if (taskId) shopTaskConditions.set(rowId, { taskId, completion, trackerId });
  }

  const furnitureById = new Map(furniture.items.map((item) => [item.id, item]));
  const appearanceById = new Map(appearance.items.map((item) => [item.id, item]));
  for (const [kind, label, cards] of [
    ["furniture", "查看家具详情", catalogLinks(furniture.items, "furniture", (item) => item.craftable ? "DIY 可制作家具" : "非制作家具")],
    ["appearance", "查看服饰详情", catalogLinks(appearance.items, "appearance", (item) => item.category)],
  ] as const) {
    for (const [id, href] of cards) {
      const furniture = kind === "furniture" ? furnitureById.get(id) : undefined;
      const appearance = kind === "appearance" ? appearanceById.get(id) : undefined;
      const fields = furniture ? furnitureProperties(furniture) : appearanceProperties(appearance);
      assign(id, kind, { href, linkLabel: label, fields: appearance?.setName ? [...fields, ["所属套装", appearance.setName]] : fields });
    }
    for (const { id } of load(kind).sets) assign(id, kind, { href: `/${kind}/sets/${id}/`, linkLabel: "查看套组成员" });
  }

  const creatures = load("creatures");
  const sizeRanges = new Map(creatures.map(({ id, codexSizeRange }) => [id, codexSizeRange]));
  for (const { id, cat, habitat, region, time, weather, season, method, codexSizeRange, codexHabitat, codexStarScores,
    exhibitionSource, exhibitionText, exhibitionReused, galleryReferencedItemId, gallery } of creatures) {
    const exhibitionImageReference = galleryReferencedItemId ? {
      id: galleryReferencedItemId,
      name: `生物 ${galleryReferencedItemId} 的资源路径${gallery ? "" : " · 资源未定位"}`,
    } : undefined;
    assign(id, "creatures", { href: `/creatures/${id}/`, linkLabel: "查看生物攻略", exhibitionImageReference, fields: [
      ["类型", cat], ["栖息生境", habitat], [codexHabitat?.configCandidate ? "图鉴出没地（配置推定）" : "图鉴出没地", codexHabitat?.zh], ["所属地区", region], ["出没时段", time],
      ["天气要求", weather], ["季节要求", season === "未知" ? undefined : season], ["捕捉方式", method],
      ["图鉴品质", creatureQuality(codexStarScores)?.label],
      ["图鉴体长范围", creatureSizeLabel(codexSizeRange)],
      ["各星级累计收藏积分", creatureScoreLabel(codexStarScores)],
      [exhibitionReused ? "展陈手记（多种生物共用）" : "展陈手记", exhibitionSource === "slot189" ? exhibitionText : undefined],
      ["展陈配图引用（配置）", exhibitionImageReference?.name],
    ] });
  }

  const materialIds = new Set(load("codex").filter(({ category, homepageExclusion }) => category === "materials" && !homepageExclusion)
    .map(({ id }) => id));
  for (const item of gardening.gathering) {
    const isMaterial = materialIds.has(item.id);
    assign(item.id, isMaterial ? "materials" : "plants", {
      href: `/gathering/${isMaterial ? "" : "all/"}#gather-${item.id}`, linkLabel: "查看采集条目", fields: [
      ["分类", item.category], ["来源", item.source],
    ] });
  }
  for (const crop of gardening.crops) {
    const growth = crop.codexGrowth;
    for (const variant of crop.variants) {
      assign(variant.fruitId, "plants", { href: `/gardening/crops/#fruit-${variant.fruitId}`, linkLabel: "查看作物形态", fields: [
        ["种子", crop.seedName], ["对应作物株", variant.plantName], ["作物形态", variant.form],
        ["图鉴品质", cropQuality(variant)?.label],
        ["图鉴成熟周期", growth && `${growth.maturityDays} 天`],
        ["图鉴收获茬数", growth && `${growth.harvestRounds} 茬`],
        ["教程初次结果", crop.days ? `${crop.days} 天` : undefined],
      ] });
    }
  }
  for (const flower of gardening.flowers) {
    if (!flower.source?.trim()) continue;
    assign(flower.materialId, "plants", { href: `/gardening/flowers/#flower-${flower.plantId}`, linkLabel: "查看对应花株", fields: [
      ["对应花株", flower.plantName], ["对应花苞", flower.budName],
      ["图鉴品质", flowerQuality(flower.flowerQualityRank)?.label],
    ] });
  }
  const tasks = load("quests").tasks;
  const rewardTasks = new Map<number, Set<string>>();
  const directRewardTasks = new Map<number, Set<string>>();
  const taskTitles = new Map(tasks.map(({ id, title }) => [id, title]));
  const taskName = (id: number) => {
    const title = taskTitles.get(id);
    return title ? `「${title}」(${id})` : String(id);
  };
  for (const task of tasks) {
    for (const step of task.steps) {
      for (const group of step.rewardGroupRef ?? []) {
        const sources = rewardTasks.get(group) ?? new Set<string>();
        sources.add(`${task.title}（${task.id}）`);
        rewardTasks.set(group, sources);
      }
    }
    for (const group of task.rewardGroups) {
      for (const { itemId } of group.items) {
        const sources = directRewardTasks.get(itemId) ?? new Set<string>();
        sources.add(`${task.title}（${task.id}） · 奖励池 ${group.groupId}`);
        directRewardTasks.set(itemId, sources);
      }
    }
  }
  const codex = load("codex");
  const codexIds = new Set(codex.map(({ id }) => id));
  const iconsById = new Map(codex.map(({ id, icon }) => [id, asset(icon)]));
  const ingredientOptions = load("recipe-ingredients");
  const ingredientUses = new Map<number, { id: number; name: string }[]>();
  for (const recipe of load("cooking")) {
    let hasIngredientOptions = false;
    const candidateCounts = recipe.conds.flatMap(({ slot, itemId, cond }) => {
      if (itemId || !cond) return [];
      const options = ingredientOptions[cond];
      const count = Array.isArray(options) ? options.length : 0;
      if (count) hasIngredientOptions = true;
      return [`槽 ${slot} · ${count ? `${count} 种候选` : "候选待核实"}`];
    });
    const recipeIngredients = recipe.exactConfig?.raw522 ? recipe.exact.map(({ itemId, name, qty }) => ({
      id: codexIds.has(itemId) ? itemId : undefined,
      name: `${name || `物品 ${itemId}`} ×${qty}`,
    })) : undefined;
    if (recipeIngredients && codexIds.has(recipe.productId)) {
      for (const { itemId, qty } of recipe.exact) {
        if (!codexIds.has(itemId)) continue;
        const uses = ingredientUses.get(itemId) ?? [];
        uses.push({ id: recipe.productId, name: `${recipe.name} ×${qty}` });
        ingredientUses.set(itemId, uses);
      }
    }
    const pools = [...new Set(recipe.rewardGroups.map((row) => row["奖励组编号"]))];
    const sources = pools.flatMap((pool) => [...(rewardTasks.get(Number(pool)) ?? [])]
      .map((task) => `${task} · 奖励池 ${pool}`));
    const recipeHref = `/cooking/${recipe.id}/`;
    assign(recipe.productId, "cooking", { href: recipeHref, linkLabel: "查看菜谱与材料", recipeIngredients,
      recipeOptionsHref: hasIngredientOptions ? `${recipeHref}#ingredient-options` : undefined, fields: [
      ["菜谱食材候选（Wiki 索引）", candidateCounts.join("；")],
      ["菜谱食材标签槽（配置）", recipe.conds.flatMap(({ slot, itemId, cond, qty }) => !itemId && cond
        ? [`槽 ${slot} · ${cond.replaceAll("食材_", "").split("|").map((part) => part.split("&").join(" 且 ")).join(" 或 ")} ×${qty}`] : []).join("；")],
      ["菜谱固定食材槽（配置）", recipe.conds.flatMap(({ slot, itemId, itemName, qty }) => itemId
        ? [`槽 ${slot} · ${itemName || `物品 ${itemId}`}（${itemId}）×${qty}`] : []).join("；")],
      ["菜谱指定食材（配置清单）", recipeIngredients?.map(({ name }) => name).join("、")],
      ["图鉴品质", recipeQuality(recipe.productQualityRank)?.label],
      ["厨具", recipe.appliance], ["基础恢复力气", recipe.baseStamina?.points],
      ["菜谱效果（配置）", recipe.effects.map(({ name, buffId }) => `${name}（${buffId}）`).join("、")],
      ["菜谱奖励池（配置）", pools.join("、")],
      ["菜谱关联任务（配置）", sources.join("、")],
      ["分享装配方道具（配置）", recipe.shareRecipe &&
        (recipe.shareRecipe.name ? `${recipe.shareRecipe.name} · ${recipe.shareRecipe.id}` : `${recipe.shareRecipe.id} · 物品定义未定位`)],
    ] });
  }

  const materials = load("materials");
  const rewardingSuites = new Map<number, { id: number; name: string }[]>();
  for (const suite of codex) {
    for (const { itemId, quantity } of suite.suiteReward?.items ?? []) {
      if (!codexIds.has(itemId)) continue;
      const suites = rewardingSuites.get(itemId) ?? [];
      suites.push({ id: suite.id, name: `${suite.name} ×${quantity}` });
      rewardingSuites.set(itemId, suites);
    }
  }
  const craftingUses = new Map<number, NonNullable<Detail["craftingUses"]>>();
  for (const item of codex) {
    const product = item.category === "furniture" ? furnitureById.get(item.id) : undefined;
    if (!product?.cardId) continue;
    for (const { id, qty } of product.mats) {
      if (!codexIds.has(id)) continue;
      const uses = craftingUses.get(id) ?? [];
      uses.push({ id: item.id, name: `${item.name} ×${qty}` });
      craftingUses.set(id, uses);
    }
  }
  const entries = codex.map((item) => {
    const category = item.category && categories.has(item.category) ? item.category as CodexCategory
      : categoryById.get(item.id) ?? "unclassified";
    let detail = details.get(item.id);
    if (category === "materials") {
      const material = materials[item.id];
      if (material && !detail) detail = { fields: [["来源", material.source || material.sourceDesc]] };
    }
    const description = item.description?.zh || undefined;
    const texts = (keys: string[]) => keys.map((key) => item.research_objectives[key]?.zh)
      .filter((value): value is string => Boolean(value));
    const objectives = texts(["7", "8", "9"]);
    const milestones = texts(["13", "14", "15"]);
    const images = [...new Set(item.season_images.map(({ url }) => url).filter(Boolean))].map((url) => asset(url)!);
    const fields = detail?.fields?.filter(([, value]) => value) ?? [];
    const quality = itemQuality(item.decorQualityRank ?? item.materialQualityRank);
    if (quality) fields.unshift(["图鉴品质", quality.label]);
    if (item.homepageExclusion) {
      fields.unshift(["首页分母", homepageExclusionLabels[item.homepageExclusion] ?? "补充配置"]);
    }
    const size = sizeRanges.get(item.id);
    const target = /^收集1只(\d+\.\d+)厘以上的$/.exec(objectives[1] ?? "");
    if (size && target) {
      const threshold = Number(target[1]);
      if (threshold < size.minCm || threshold > size.maxCm) {
        const comparison = threshold < size.minCm ? "低于配置下限" : "高于配置上限";
        fields.push(["研究体长目标与配置范围", `${target[1]} 厘${comparison}（${creatureSizeLabel(size)}）`]);
      }
    }
    if (item.shopProducts?.length) {
      fields.push(["同号商店商品（配置）", item.shopProducts.map(({ id, groupId }) => `${id}（货组 ${groupId}）`).join("、")]);
      const pages = item.shopProducts.flatMap(({ pages }) => pages.map(({ id }) => id));
      if (pages.length) fields.push(["商品所属商店页面（配置）", [...new Set(pages)].join("、")]);
      const dailyProducts = item.shopProducts.flatMap(({ id, pages }) => {
        const dailyPages = pages.filter(({ refresh }) => refresh === "STORE_PAGE_DAILY_REFRESH");
        return dailyPages.length ? [`商品 ${id}（商店页 ${dailyPages.map((page) => page.id).join("、")}）`] : [];
      });
      if (dailyProducts.length) fields.push(["每日刷新商品（配置）", dailyProducts.join("；")]);
      const conditions = item.shopProducts.flatMap(({ id, trackerRule }) => {
        const condition = trackerRule?.taskId ? { ...trackerRule, taskId: trackerRule.taskId, completion: false }
          : shopTaskConditions.get(id);
        if (!condition) return [];
        const { taskId, completion, trackerId } = condition;
        const title = taskTitles.get(taskId);
        return [`商品 ${id}：${completion ? "完成任务" : "任务阶段"} ${title ? `「${title}」` : taskId}（追踪器 ${trackerId}）`];
      });
      if (conditions.length) fields.push(["商品关联任务条件（配置）", conditions.join("；")]);
      const activities = item.shopProducts.flatMap(({ id, trackerRule }) => trackerRule?.activityId
        ? [`商品 ${id}：活动 ${trackerRule.activityId} 开启期间（追踪器 ${trackerRule.trackerId}）`] : []);
      if (activities.length) fields.push(["商品关联活动条件（配置）", activities.join("；")]);
      const counts = item.shopProducts.flatMap(({ id, trackerRule }) => {
        const rule = trackerRule?.countRule;
        if (!rule) return [];
        const condition = rule.itemId
          ? `消耗${trackerRule.itemName || rule.itemId}，目标 ${rule.goal}，配置阈值 ${rule.threshold}（原因编号 ${rule.reason}）`
          : rule.trackerIds ? `满足 ${rule.goal} 个子追踪器（${rule.trackerIds.join("、")}）`
          : `计数 ${rule.counter}，目标 ${rule.goal}`;
        return [`商品 ${id}：${condition}（追踪器 ${trackerRule.trackerId}）`];
      });
      if (counts.length) fields.push(["商品关联计数条件（配置）", counts.join("；")]);
      const secondary = item.shopProducts.flatMap(({ id, secondaryTrackerRule: rule }) => {
        if (!rule) return [];
        const condition = rule.kind === "taskStage" ? `任务阶段 ${taskName(rule.taskId)}`
          : rule.kind === "finishTaskCount" ? `完成任务 ${rule.taskIds.map(taskName).join("、")}`
          : rule.kind === "activityClosed" ? `活动 ${rule.activityId} 关闭`
          : `修复生态区域 ${rule.habitat ? `「${rule.habitat.name}」` : ""}${rule.habitatId}`;
        return [`商品 ${id}：${condition}（追踪器 ${rule.trackerId}，目标 ${rule.goal}）`];
      });
      if (secondary.length) fields.push(["商品次级追踪器（配置）", secondary.join("；")]);
      const tabs = item.shopProducts.flatMap(({ groupId }) => shopTabByGroup.get(groupId) ?? []);
      if (tabs.length) fields.push(["格连商店页签（配置）", [...new Set(tabs)].join("、")]);
    }
    if (item.researchPoolReferences?.pools.length) {
      const pools = item.researchPoolReferences.pools.map(({ index, id, items }) => {
        const contents = items.map(({ itemId, name, quantity }) => `${name || itemId} ×${quantity}`).join("、");
        return `索引 ${index} · 奖励池 ${id}（${contents}）`;
      });
      fields.push(["研究配置引用的奖励池", pools.join("；")]);
    }
    if (item.itemRewardPools?.length) {
      fields.push(["物品所属奖励池（配置）", [...new Set(item.itemRewardPools.map(({ id }) => id))].join("、")]);
    }
    if (item.appearanceUnlockCards?.length) {
      fields.push(["外观解锁卡（配置）", item.appearanceUnlockCards.map(({ id, name }) => name ? `${name} · ${id}` : id).join("、")]);
      const sources = item.appearanceUnlockCards.flatMap(({ id, sources }) =>
        sources.map(({ text }) => `${text}（${id}）`));
      const pools = item.appearanceUnlockCards.flatMap(({ id, rewardPools }) =>
        rewardPools.map((pool) => `${pool.id}（${id}）`));
      if (sources.length) fields.push(["解锁卡获取方式（配置）", [...new Set(sources)].join("、")]);
      if (pools.length) fields.push(["解锁卡所属奖励池（配置）", [...new Set(pools)].join("、")]);
      const products = item.appearanceUnlockCards.flatMap(({ shopProducts }) =>
        shopProducts.map(({ id, groupId }) => `商品 ${id}（货组 ${groupId}）`));
      if (products.length) fields.push(["解锁卡商店商品（配置）", products.join("、")]);
    }
    if (item.acquisitionSources?.length) {
      fields.push(["获取方式（配置）", [...new Set(item.acquisitionSources.map(({ text }) => text))].join("、")]);
    }
    const directTasks = directRewardTasks.get(item.id);
    if (directTasks?.size) fields.push(["物品关联任务奖励（配置）", [...directTasks].join("、")]);
    const furnitureItem = category === "furniture" ? furnitureById.get(item.id) : undefined;
    if (furnitureItem?.cardId) {
      fields.push(["制作创想卡（配置）", `${furnitureItem.cardName} · ${furnitureItem.cardId}`]);
      const craftingMaterials = furnitureItem.mats.map(({ id, name, qty }) => ({
        id: codexIds.has(id) ? id : undefined,
        name: `${name} ×${qty}`,
      }));
      if (craftingMaterials.length) {
        fields.push(["制作材料（配置）", craftingMaterials.map(({ name }) => name).join("、")]);
        detail = { ...detail, craftingMaterials };
      }
    }
    const uses = craftingUses.get(item.id);
    if (uses?.length) {
      fields.push(["用于制作家具（配置）", uses.map(({ name }) => name).join("、")]);
      detail = { ...detail, craftingUses: uses };
    }
    const cardSources = furnitureItem?.questSources;
    if (cardSources?.length) {
      fields.push(["创想卡关联任务（配置）", cardSources.map(({ taskId, groupId }) =>
        `${taskTitles.get(taskId) || "任务"}（${taskId}） · 奖励池 ${groupId}`).join("、")]);
    }
    if (item.fixedCollectionPoints) fields.push(["配置收藏积分", item.fixedCollectionPoints.points]);
    if (item.fruitBaseStamina) fields.push(["基础恢复力气", item.fruitBaseStamina.points]);
    if (item.creatureDisplayNumber) {
      fields.push(["配置展示编号", String(item.creatureDisplayNumber.number).padStart(3, "0")]);
    }
    if (item.activityReference) {
      const { id, type, names } = item.activityReference;
      const target = [...new Set(names.filter(Boolean))].join(" / ");
      fields.push([names.length ? "关联卡池（配置）" : "关联活动（配置）", `${target || type} · ${id}`]);
    }
    if (item.snowfallMembership) {
      const { kind, index } = item.snowfallMembership;
      fields.push(["季节归属（配置）", kind === "suite" ? "沐雪季 · 生物套组" : `沐雪季 · 生物 · 序号 ${index}`]);
    }
    if (item.roadReferences) {
      const conditions = item.roadReferences.shop.flatMap(({ id, trackerCondition, trackerTask }) => {
        if (!trackerCondition) return [];
        if (!trackerTask) return [`商品 ${id}（追踪器目标参数 ${trackerCondition}）`];
        const { taskId, requiredCompletions } = trackerTask;
        const title = taskTitles.get(taskId);
        return [`商品 ${id}：完成${title ? `「${title}」` : `任务 ${taskId}`} ${requiredCompletions} 次`];
      });
      if (conditions.length) fields.push(["道路商品上架条件（配置）", conditions.join("；")]);
      const daily = item.roadReferences.shop.flatMap(({ id, dailyShop }) => dailyShop
        ? [`商品 ${id}（商店页 ${dailyShop.pages.map((page) => page.id).join("、")}）`] : []);
      if (daily.length) fields.push(["每日刷新商品（配置）", daily.join("；")]);
      for (const [label, references] of [["道路铺设配置", item.roadReferences.placement],
        ["道路商店配置", item.roadReferences.shop]] as const) {
        if (references.length) fields.push([label, references.map(({ id }) => id).join("、")]);
      }
    }
    const suiteLinks: Detail["suiteLinks"] = {};
    const recipes = ingredientUses.get(item.id);
    if (recipes?.length) suiteLinks["用到此食材的菜肴（配置清单）"] = recipes;
    const rewardSources = rewardingSuites.get(item.id);
    if (rewardSources?.length) suiteLinks["可获得此物品的套组（配置）"] = rewardSources;
    if (item.configuredSuite) {
      const { id, name } = item.configuredSuite;
      suiteLinks["所属套组（配置）"] = [{ id, name }];
    }
    if (item.configuredMembers?.length) {
      suiteLinks["套组成员（配置）"] = item.configuredMembers.map(({ id, name }) => ({
        id, name, icon: item.category === "plants" && !item.icon ? iconsById.get(id) : undefined,
      }));
    }
    for (const [label, links] of Object.entries(suiteLinks)) {
      fields.push([label, links.map(({ name }) => name).join("、")]);
    }
    if (Object.keys(suiteLinks).length) detail = { ...detail, suiteLinks };
    if (item.suiteReward) {
      const suiteRewards = item.suiteReward.items.map(({ itemId, name, quantity }) => ({
        id: codexIds.has(itemId) ? itemId : undefined,
        name: `${name} ×${quantity}`,
      }));
      fields.push(["套组完成奖励（配置）", suiteRewards.map(({ name }) => name).join("、")]);
      detail = { ...detail, suiteRewards };
    }
    // 有归属页（detail.href）的条目：物品属性下放到卡片/详情页，拾光详情只保留系统级与跨条目内容。
    // 套组条目没有独立卡片页，其字段继续留在拾光页。
    const owned = Boolean(detail?.href) && detail?.linkLabel !== "查看套组成员";
    const tags = shopTagData(item);
    const splitFields = owned ? splitOwnedFields(item.id, fields, item, catalogOnlyCategories.has(category)) : fields;
    // 凡已输出商店标签的条目（含非归属页路径），kv 中一律不再平铺这两条；没有标签时保留原样以免丢信息。
    const keptFields = tags.tabs.length || tags.dailyPages.length
      ? splitFields.filter(([label]) => !shopTagFieldLabels.has(label)) : splitFields;
    if (detail || keptFields.length) detail = { ...detail, fields: keptFields };
    return {
      id: item.id, title: item.name || item.en || `拾光记录 ${item.id}`, en: item.en || undefined, category,
      sciName: item.scientific_name_text?.zh || undefined, description,
      itemDescription: !description && item.itemDescription || undefined,
      objectives: !owned && objectives.length ? objectives : undefined, milestones: !owned && milestones.length ? milestones : undefined,
      images: images.length ? images : undefined, icon: asset(item.icon), detail,
      quality, homepageExclusion: item.homepageExclusion,
      ...(tags.tabs.length || tags.dailyPages.length ? { shopTags: {
        ...(tags.tabs.length ? { tabs: tags.tabs } : {}), ...(tags.dailyPages.length ? { dailyPages: tags.dailyPages } : {}),
      } } : {}),
    };
  });
  cachedEntries = entries;
  return entries;
}
