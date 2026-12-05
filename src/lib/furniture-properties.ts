import type { FurnitureItem } from "./wiki";
import { tagTone } from "./tag-tones";

export function furnitureProperties(item: FurnitureItem): [string, string][] {
  const details = item.furnitureDetails;
  if (!details) return [];
  const fields: [string, string][] = [];
  if (details.size) {
    const { width, depth } = details.size;
    const fmt = (n: number) => String(Math.round(n));
  fields.push(["尺寸", `${fmt(width)}x${fmt(depth)}`]);
  }
  if (details.defaultColorTags?.length) fields.push(["配置默认颜色", details.defaultColorTags.join("、")]);
  if (details.materialDisplayTags?.length) fields.push(["材质", details.materialDisplayTags.join("、")]);
  else if (details.materialTags?.length) fields.push(["配置材质", details.materialTags.join("、")]);
  return fields;
}

export type PropertyTag = { text: string; tone: string };

/** 与 FurnitureProperties 组件相同的胶囊（文字与配色），供卡片的 `sub` 副标签插槽直接渲染。 */
export function furniturePropertyTags(item: FurnitureItem): PropertyTag[] {
  return furnitureProperties(item).map((field) => ({
    text: field[0] === "尺寸" ? `尺寸：${field[1]}` : field[1],
    tone: field[0] === "尺寸" ? tagTone("size") : field[0].startsWith("配置默认颜色") ? tagTone("color") : tagTone("material"),
  }));
}
