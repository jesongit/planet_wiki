export const furnitureSearchIndexHref = "/furniture/search/index.json";

// 一页最多 48 个结果，每片 4 张卡，所以冷加载最多传输 192 张卡的 HTML。
export const furnitureCardShardSize = 4;

export class FurnitureCatalogChanged extends Error {}

export type FurnitureSearchRow = [
  id: number,
  name: string,
  category: string,
  quality: string,
  tier: string,
  group: string,
  craftable: 0 | 1,
  outside: 0 | 1,
  text: string,
  subcategory: string,
  color: string,
  material: string,
];
