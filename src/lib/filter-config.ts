// 筛选相关纯配置与标签逻辑（无 DOM 依赖，可同时在 Astro 服务端与客户端脚本中使用）
export const pillDimensions: Record<string, string[]> = {
  creatures: ["category", "quality", "region", "time", "weather", "season"],
  cooking: ["quality", "appliance", "typeCn", "dishTags", "effects", "clientTierCn"],
  furniture: ["craftable", "quality", "group", "set"],
  appearance: ["category", "quality", "set"],
  gathering: ["category"],
  crops: ["quality", "crop", "mutation"],
  flowers: ["flower", "color", "source"],
  chains: [],
  guides: ["category"],
  achievements: ["category"],
  neighbors: [],
};

export const names: Record<string, string> = {
  category: "分类",
  quality: "品质",
  region: "地区",
  time: "时段",
  weather: "天气",
  season: "季节",
  appliance: "厨具",
  typeCn: "类型",
  dishTags: "菜式",
  effects: "效果",
  clientTierCn: "档位",
  craftable: "来源",
  days: "成熟周期",
  mutation: "变异色",
  crop: "作物",
  flower: "花名",
  color: "颜色",
  source: "来源",
  group: "大类",
  set: "套组",
};

export const placeholders: Record<string, string> = {
  creatures: "搜索动物名称、英文名、生境或捕捉方式...",
  cooking: "搜索菜谱名、英文名、厨具或食材...",
  furniture: "搜索家具名称、图纸名、材料或套组...",
  appearance: "搜索外观名称、标签、来源或套组...",
  gathering: "搜索采集素材名称、标签或来源...",
  crops: "搜索作物、产物形态或幼苗...",
  flowers: "搜索花株、花苞、花艺素材或来源...",
  chains: "搜索种子、树苗或生长阶段...",
  guides: "搜索生活问答关键词，如：浇水、联机...",
  achievements: "搜索成就名称、大类或描述...",
  neighbors: "搜索友邻名字、台词或偏爱礼物...",
};

export const collectLabels: Record<string, { label: string; missing: string; done: string }> = {
  creatures: { label: "收录", missing: "未收录", done: "已收录" },
  cooking: { label: "收集", missing: "未收集", done: "已收集" },
  furniture: { label: "解锁", missing: "未解锁", done: "已解锁" },
  appearance: { label: "收集", missing: "未收集", done: "已收集" },
  crops: { label: "收集", missing: "未集齐", done: "已集齐" },
  flowers: { label: "收集", missing: "未收集", done: "已收集" },
  achievements: { label: "进度", missing: "未满档", done: "已满档" },
};

export const SEASONS = ["春季", "夏季", "秋季", "冬季"] as const;

export const qualityOrder: Record<string, number> = {
  金色品质: 1,
  星屿特产: 1,
  "DIY 套组": 1,
  限定外观: 1,
  含金色果王: 1,
  金色果王: 1,
  紫色品质: 2,
  限定出没: 2,
  "DIY 图纸": 2,
  主题套组: 3,
  套装单品: 2,
  含变异形态: 2,
  普通品质: 4,
  普通: 4,
  次品: 5,
  常规生物: 4,
  常规家具: 4,
  常规外观: 4,
  常规作物: 4,
};

export function qualityDotClass(value: string): string {
  if (/金色|特产|DIY 套组|限定外观|果王/.test(value)) return "is-gold";
  if (/紫色|限定出没|DIY 图纸|主题套组|套装单品|变异/.test(value)) return "is-purple";
  if (/常规作物/.test(value)) return "is-green";
  if (/普通/.test(value)) return "is-green";
  return "is-blue";
}

export function formatOptionLabel(key: string, value: string): string {
  if (key === "craftable") return value === "true" ? "DIY 可制作" : "非制作家具";
  if (key === "region") return value.replace(/星屿特产$/, "") || value;
  if (key === "weather") return value === "任意天气" ? "任意" : value;
  if (key === "appliance") return value === "通用厨具" ? "通用" : value;
  if (key === "typeCn") {
    if (value === "常规菜谱") return "常规";
    if (value === "初始自带") return "初始";
    if (value === "隐藏/秘制") return "秘制";
  }
  return value;
}
