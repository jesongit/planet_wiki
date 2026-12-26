import { groundPlantingOrder, supplementalCatalogs } from "./supplemental-catalogs";

const cookingDimensions = ["quality", "appliance", "dishTags", "stamina", "effects", "clientTierCn"];
const cookingCollection = { label: "标记", missing: "未标记", done: "已标记" };

// 筛选相关纯配置与标签逻辑（无 DOM 依赖，可同时在 Astro 服务端与客户端脚本中使用）
export const pillDimensions: Record<string, string[]> = {
  creatures: ["category", "quality", "region"],
  cooking: cookingDimensions,
  furniture: ["category", "subcategory", "quality", "color", "material", "group"],
  appearance: ["category", "quality"],
  shop: ["shelf", "quality"],
  "tv-shopping": ["category", "quality"],
  "design-cards": ["category"],
  "bazaar-shop": ["category"],
  actions: ["category"],
  "starsea-travel": ["starseaZone", "area", "islandType", "theme"],
  gathering: ["major", "category"],
  crops: ["quality", "crop", "mutation"],
  flowers: ["flower", "color", "quality", "source"],
  chains: [],
  achievements: ["category"],
  neighbors: ["encounterArea"],
  ...Object.fromEntries(supplementalCatalogs.map(({ kind, filters }) => [kind, [...filters]])),
};

export const limitDimensions: Record<string, readonly string[]> = {
  creatures: ["collect", "weather", "time", "season"],
  furniture: ["collect", "craftable"],
};

export const searchOnlyKinds: ReadonlySet<string> = new Set(["gift-boxes"]);

/** 不提供排序的图鉴：筛选条不渲染「排序」行，客户端也不创建排序 UI，始终保持页面默认顺序。 */
export const noSortKinds: ReadonlySet<string> = new Set(["neighbors", "achievements", "starsea-travel", ...searchOnlyKinds]);

export const cookingCategoryOrder = [
  "炒菜", "炖菜", "烧烤", "汤羹", "甜点", "饮品", "炸物", "主食", "奇迹盛宴", "暖冬沐雪",
] as const;

export const furnitureCategoryOrder: readonly string[] = ["起居", "功能家具", "硬装", "装饰物", "绿植", "户外布设", "其他"];

const categoryOrders: Record<string, readonly string[]> = {
  creatures: ["河鱼", "海鱼", "昆虫", "赶海生物"],
  furniture: furnitureCategoryOrder,
  appearance: ["连体装", "上装", "下装", "袜子", "鞋子", "饰品", "头发", "眉毛", "眼睛", "工具"],
  "tv-shopping": ["每日上新", "星礼好物"],
  "bazaar-shop": ["实用好物", "街市风尚", "家具装饰"],
  actions: ["常规动作", "好友动作"],
  "ground-designs": ["路面", "印花"],
  "planet-decorations": ["草地纹路", "草地颜色"],
};

export function compareFilterOptions(kind: string, key: string, a: string, b: string) {
  if (key === "quality") return (qualityOrder[a] ?? 99) - (qualityOrder[b] ?? 99);
  if (key === "subcategory") return a.localeCompare(b, "zh-CN");
  const cooking = kind === "cooking";
  if (cooking && key === "stamina") return Number(a) - Number(b);
  const order = key === "category" ? categoryOrders[kind]
    : key === "dishTags" && cooking ? cookingCategoryOrder
    : key === "planting" ? groundPlantingOrder : undefined;
  if (!order) return 0;
  const first = order.indexOf(a);
  const second = order.indexOf(b);
  return (first < 0 ? order.length : first) - (second < 0 ? order.length : second);
}

export const shopSortOptions = [
  { field: "id", label: "默认", dir: "asc", toggleable: false },
  { field: "name", label: "名称", dir: "asc", toggleable: true },
  { field: "quality", label: "品质", dir: "desc", toggleable: true },
  { field: "price", label: "价格", dir: "asc", toggleable: true },
] as const;
export const tvShoppingSortOptions = shopSortOptions.filter(({ field }) => field !== "quality");
export const craftValueSortOptions = [
  { field: "price", label: "价格", dir: "desc", toggleable: true },
  { field: "cost", label: "成本", dir: "desc", toggleable: true },
  { field: "profit", label: "利润", dir: "desc", toggleable: true },
  { field: "profitRate", label: "利润率", dir: "desc", toggleable: true },
] as const;
export const cookingValueSortOptions = [
  ...craftValueSortOptions,
  { field: "value", label: "性价比", dir: "desc", toggleable: true },
] as const;
export const cookingProficiencySort = { field: "proficiency", label: "熟练度", dir: "desc", toggleable: true } as const;
export const noQualityLabel = "无品质";

export const names: Record<string, string> = {
  major: "大类",
  category: "分类",
  quality: "品质",
  region: "地区",
  area: "区域",
  starseaZone: "星域",
  islandType: "岛屿类型",
  encounterArea: "邂逅区域",
  theme: "主题",
  time: "时段",
  weather: "天气",
  season: "季节",
  appliance: "厨具",
  typeCn: "类型",
  dishTags: "菜式",
  stamina: "力气",
  effects: "效果",
  clientTierCn: "档位",
  days: "成熟周期",
  mutation: "变异色",
  crop: "品种",
  flower: "品种",
  color: "颜色",
  material: "材质",
  subcategory: "小类",
  source: "来源",
  group: "大类",
  shelf: "货架",
  set: "套组",
  planting: "种植",
};

export const placeholders: Record<string, string> = {
  creatures: "搜索生物名称、图鉴编号、生境或捕捉方式...",
  cooking: "搜索菜谱名、英文名、厨具或食材...",
  furniture: "搜索家具名称、图纸名、材料或套组...",
  appearance: "搜索外观名称、标签、来源或套组...",
  shop: "搜索商品名称或编号...",
  "gift-boxes": "搜索礼包、编号或物品名称...",
  entertainment: "搜索娱乐用具名称、编号或来源...",
  "tv-shopping": "搜索商品、编号或标签...",
  "design-cards": "搜索创想卡、家具、编号或来源...",
  "bazaar-shop": "搜索街市商品、编号或类别...",
  actions: "搜索动作名称、编号或来源...",
  "starsea-travel": "搜索岛屿名称、编号或资源...",
  titles: "搜索称号名称、编号或来源...",
  gathering: "搜索采集物名称、分类或来源...",
  crops: "搜索作物、产物形态或幼苗...",
  flowers: "搜索花株、花苞、花艺素材或来源...",
  chains: "搜索种子、树苗或生长阶段...",
  achievements: "搜索名称、大类或描述...",
  neighbors: "搜索友邻名字、邂逅区域或礼物...",
};

export const collectLabels: Record<string, { label: string; missing: string; done: string }> = {
  creatures: { label: "标记", missing: "未标记", done: "已标记" },
  cooking: cookingCollection,
  furniture: { label: "标记", missing: "未标记", done: "已标记" },
  appearance: { label: "标记", missing: "未标记", done: "已标记" },
  crops: { label: "标记", missing: "未标记", done: "已标记" },
  flowers: { label: "标记", missing: "未标记", done: "已标记" },
  "design-cards": { label: "标记", missing: "未标记", done: "已标记" },
  actions: { label: "标记", missing: "未标记", done: "已标记" },
  ...Object.fromEntries(["shop", "tv-shopping", "bazaar-shop", ...supplementalCatalogs.map(row => row.kind)]
    .filter(kind => !searchOnlyKinds.has(kind))
    .map(kind => [kind, { label: "标记", missing: "未标记", done: "已标记" }])),
  gathering: { label: "标记", missing: "未标记", done: "已标记" },
  achievements: { label: "标记", missing: "未标记", done: "已标记" },
};

export const SEASONS = ["春季", "夏季", "秋季", "冬季"] as const;

// 数值越小越靠前（高品质在前）。同时保留带「品质」后缀的旧名，兼容尚未更新的调用方。
export const qualityOrder: Record<string, number> = {
  焕彩: 0,
  焕彩品质: 0,
  幻彩: 0,
  幻彩品质: 0,
  星屿特产: 1,
  "DIY 套组": 1,
  限定外观: 1,
  含金色果王: 1,
  金色果王: 1,
  金色: 1,
  金色品质: 1,
  蓝色: 3,
  蓝色品质: 3,
  白色: 5,
  白色品质: 5,
  果王: 1,
  丰硕: 2,
  奇异: 2,
  常规: 4,
  // 菜谱档位（clientTier：简单 1 → 招牌 2 → 宴客 3 → 秘制 4）
  秘制: 1,
  紫色: 2,
  紫色品质: 2,
  限定出没: 2,
  "DIY 图纸": 2,
  主题套组: 3,
  宴客: 2,
  套装单品: 2,
  含变异形态: 2,
  招牌: 3,
  普通: 4,
  次品: 5,
  常规生物: 4,
  常规家具: 4,
  常规外观: 4,
  常规作物: 4,
  简单: 4,
  [noQualityLabel]: 99,
};

export function qualityDotClass(value: string): string {
  if (value === noQualityLabel) return "is-gray";
  // 与 qualityOrder 的键保持一致（新旧品质名都识别）。
  if (/^[幻焕]彩(?:品质)?$/.test(value)) return "is-prismatic";
  if (/金色|特产|DIY 套组|限定外观|果王|秘制/.test(value)) return "is-gold";
  if (value === "白色" || value === "白色品质" || value === "次品") return "is-white";
  if (value === "蓝色" || value === "蓝色品质") return "is-blue";
  if (/紫色|限定出没|DIY 图纸|主题套组|套装单品|变异|宴客|丰硕|奇异/.test(value)) return "is-purple";
  if (/常规作物|^常规$/.test(value)) return "is-green";
  if (/普通|简单/.test(value)) return "is-green";
  return "is-blue";
}

export function formatOptionLabel(key: string, value: string): string {
  if (key === "region") return value.replace(/星屿特产$/, "") || value;
  if (key === "weather") return value === "任意天气" ? "任意" : value;
  if (key === "appliance") return value === "通用厨具" ? "通用" : value;
  // 兜底：品质值若仍带「品质」后缀（来自旧数据），展示时去掉。
  if (key === "quality" && value !== noQualityLabel) return value.replace(/品质$/, "") || value;
  return value;
}
