import type { GardenCrop } from "../../../../src/lib/wiki";
import type { CodexFacts } from "./catalog";

export interface Crop extends Omit<GardenCrop, "variants"> {
  variants: (GardenCrop["variants"][number] & { inHomepageCodex: boolean; suiteId?: number; hasUses?: boolean })[];
}

export interface Flower {
  hasUses?: boolean;
  plantId: number;
  plantName: string;
  species: string;
  color: string;
  quality?: { label: string; code?: string; tier?: string };
  budId: number | null;
  budName: string;
  materialId: number;
  materialName: string;
  source: string;
  harvestNote?: string;
  icon: string;
  materialIcon?: string;
  suiteId?: number;
  flowerInHomepageCodex: boolean;
}

export interface GatheringItem {
  hasUses?: boolean;
  id: number;
  name: string;
  en: string;
  tag: string;
  category: string;
  source: string;
  desc: string;
  icon: string;
  inCodex: boolean;
  quality?: { label: string; tier: string };
  codexFacts?: CodexFacts;
}

export interface GardeningData {
  crops: Crop[];
  flowers: Flower[];
  flowerRecipes: { species: string; recipes: { parentA: number; parentB: number; result: number }[] }[];
  chains: {
    seedId: number; seedName: string; icon: string; chain: string; flower: string;
    stages: { id: number; name: string }[]; initialEffect: string; flowerMaterialId: number | null;
  }[];
  gathering: GatheringItem[];
  fertilizers: { itemId: number; name: string; desc: string }[];
  watering: { visitors: number[]; neighbors: number[]; note: string };
  tips: { topic: string; text: string }[];
}

export const gardeningLinks = [
  { href: "/gardening/crops/", title: "作物图鉴", description: "查成熟天数、收获轮次和果实变体。" },
  { href: "/gardening/flowers/", title: "花卉图鉴", description: "按品种或花色查花株、花卉来源与品质。" },
  { href: "/gardening/cultivation/#flower-routes", title: "种植培育", description: "查目标花色的亲本搭配和培育步骤。" },
  { href: "/gardening/chains/", title: "植物生长链", description: "从种子追踪幼苗、成株和开花产物。" },
];

export const flowerGrowingGuide = [
  "选用同品种花株。同色配方也需要两株亲本。",
  "同色亲本可按棋盘格错开。异色亲本可交错摆放，并给新株留空位。",
  "每天给亲本浇水，也可请友邻助浇。次日检查空位，留下新花色供下一轮杂交。",
];

export function wateringRows({ visitors, neighbors }: GardeningData["watering"]) {
  return [...new Set([...visitors, ...neighbors])].sort((a, b) => a - b).map(value => ({
    value, visitorTier: visitors.indexOf(value) + 1, neighborTier: neighbors.indexOf(value) + 1,
  }));
}

export const plainPlantText = (text: string) => text.replace(/<\/?color[^>]*>/g, "");

export function flowerName(flower: Flower) {
  return flower.plantName.replace(/株$/, "");
}

export const comparePlantSuites = (a?: number, b?: number) => (a ?? Number.MAX_SAFE_INTEGER) - (b ?? Number.MAX_SAFE_INTEGER);
