// 标签配色映射：颜色由维度语义决定，任何情况下都不受品质（tier）影响。
// 返回值为 global.css 中的 `.tag-*` 类名；空字符串表示使用 `.tag` 的默认灰色。

export type TagToneKey =
  | "tag-blue"
  | "tag-green"
  | "tag-gold"
  | "tag-purple"
  | "tag-teal"
  | "tag-red"
  | "tag-slate"
  | "tag-orange"
  | "";

const toneByKey: Record<string, TagToneKey> = {
  // 生物
  category: "tag-blue",
  // region 地区 → 默认灰
  habitat: "tag-green",
  time: "tag-gold",
  weather: "tag-blue",
  season: "tag-purple",
  // 料理
  stamina: "tag-gold",
  effects: "tag-teal",
  dishTagsMeatVeg: "tag-red",
  quality: "tag-slate",
  taste: "tag-orange",
  appliance: "tag-purple",
  // dish 菜式
  dish: "tag-green",
  dishTags: "tag-green",
  // tier 档位：与主标签胶囊（中性灰）区分，用蓝色
  tier: "tag-blue",
  clientTierCn: "tag-blue",
  // group 大类 → 默认灰
  size: "tag-blue",
  color: "tag-purple",
  material: "tag-gold",
  style: "tag-green",
  // set 套装 / 套组
  set: "tag-purple",
  // source 来源
  source: "tag-green",
  craftable: "tag-green",
  daily: "tag-gold",
  // crop 品种
  crop: "tag-blue",
  flower: "tag-blue",
  mutation: "tag-purple",
  // harvest 茬数
  harvest: "tag-blue",
  // maturity 成熟期
  maturity: "tag-green",
};

/** 未知键返回 ""（默认灰）。 */
export function tagTone(key: string): TagToneKey {
  return toneByKey[key] ?? "";
}

/** 直接可用于 class:list / className 的类名字符串（未知键返回 "tag"）。 */
export function tagClass(key: string): string {
  const tone = tagTone(key);
  return tone ? `tag ${tone}` : "tag";
}
