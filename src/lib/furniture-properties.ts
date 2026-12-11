import type { FurnitureItem } from "./wiki";
import { tagTone } from "./tag-tones";

export function furnitureMaterialTags(details: FurnitureItem["furnitureDetails"]) {
  return details?.materialDisplayTags?.length ? details.materialDisplayTags : (details?.materialTags ?? []);
}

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
  const materialTags = furnitureMaterialTags(details);
  if (materialTags.length) fields.push([details.materialDisplayTags?.length ? "材质" : "配置材质", materialTags.join("、")]);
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
