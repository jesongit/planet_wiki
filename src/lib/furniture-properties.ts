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

export function furniturePropertyTags(item: FurnitureItem): PropertyTag[] {
  return furnitureProperties(item)
    .filter(([label]) => label !== "尺寸")
    .map(([label, value]) => ({
      text: value,
      tone: label.startsWith("配置默认颜色") ? tagTone("color") : tagTone("material"),
    }));
}
