import type { AppearanceItem } from "./wiki";
import { tagTone } from "./tag-tones";

export function appearanceProperties(item?: AppearanceItem): [string, string][] {
  const details = item?.appearanceDetails;
  if (!details) return [];
  const fields: [string, string][] = [];
  if (details.defaultColorTags?.length) fields.push(["配置默认颜色", details.defaultColorTags.join("、")]);
  if (details.materialTags?.length) fields.push(["材质", details.materialTags.join("、")]);
  if (details.styleTags?.length) fields.push(["风格", details.styleTags.join("、")]);
  return fields;
}

export type PropertyTag = { text: string; tone: string };

/** 与 AppearanceProperties 组件相同的胶囊（文字与配色），供卡片的 `sub` 副标签插槽直接渲染。 */
export function appearancePropertyTags(item?: AppearanceItem): PropertyTag[] {
  return appearanceProperties(item).map(([label, value]) => ({
    text: value,
    tone: label.startsWith("配置默认颜色") ? tagTone("color") : label === "材质" ? tagTone("material") : tagTone("style"),
  }));
}
