import { load } from "@/lib/wiki";
import { flowerQuality } from "@/lib/flower-quality";
import { flowerInHomepageCodex } from "@/lib/codex-homepage";
import { flowerRecipeGroups } from "@/lib/flower-recipes";

const { flowers } = load("gardening");

// 花名：去掉株名尾部的「株」，再按品种名截掉颜色前缀（白百合株 → 百合）
const SPECIES = [
  "大花马齿苋", "百子莲", "百日菊", "矮牵牛", "冰凌花", "帝王花", "风铃草",
  "美人蕉", "小丽花", "朱顶红", "向日葵", "紫罗兰", "月季", "百合", "雏菊",
];
export const splitFlowerName = (plantName: string) => {
  const bare = plantName.replace(/株$/, "");
  const species = SPECIES.find((s) => bare.endsWith(s));
  const color = species ? bare.slice(0, bare.length - species.length) : bare;
  return { color: bare === "紫罗兰" ? "紫" : color, species: species ?? bare };
};

export const flowerCards = flowers.map((f) => ({
  ...f,
  ...splitFlowerName(f.plantName),
  quality: flowerQuality(f.flowerQualityRank),
})).sort((a, b) => a.plantId - b.plantId);
export const visibleFlowers = flowerCards.filter(flowerInHomepageCodex);

export type FlowerCard = (typeof flowerCards)[number];
export type CardRecipe = { parentA: FlowerCard; parentB: FlowerCard; result: FlowerCard };

const flowersById = new Map(visibleFlowers.map((flower) => [flower.plantId, flower] as const));
export const flowerRouteGroups = flowerRecipeGroups.flatMap(({ species, recipes }) => {
  const resolved: CardRecipe[] = [];
  for (const [a, b, out] of recipes) {
    const parentA = flowersById.get(a);
    const parentB = flowersById.get(b);
    const result = flowersById.get(out);
    if (parentA?.species === species && parentB?.species === species && result?.species === species) {
      resolved.push({ parentA, parentB, result });
    }
  }
  return resolved.length ? [{ species, recipes: resolved }] : [];
});
