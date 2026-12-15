export const supplementalCatalogs = [
  { kind: "gift-boxes", title: "礼包", description: "查询礼包的可能掉落与配置数量，也可按奖励名称反查礼包。", filters: [] },
  { kind: "entertainment", title: "娱乐用具", description: "按分类查找比波兔等娱乐用具，查看物品说明和已知获取方式。", filters: ["category"] },
  { kind: "planet-decorations", title: "星球装饰", description: "查询露卡果实的装饰效果与获取方式，包含草地纹路、草地颜色、河流、云朵和星座等分类。", filters: ["category"] },
  { kind: "avatars", title: "头像", description: "按名称、编号或类别查找友邻、创作者和平台头像。", filters: ["category"] },
  { kind: "titles", title: "称号", description: "按名称、编号或获取方式查找游戏称号，可筛选友邻称号和星球居民称号。", filters: ["category"] },
  { kind: "building-blueprints", title: "建筑图纸", description: "查看友邻小屋和作物园图纸的用途及获取方式。", filters: [] },
  { kind: "ground-designs", title: "路面与印花", description: "查阅可铺设的路面和印花图案，按分类、种植或印花套组筛选。", filters: ["category", "planting", "set"] },
] as const;

export type SupplementalCatalogKind = (typeof supplementalCatalogs)[number]["kind"];

export interface CatalogSource {
  text: string;
  href?: string;
}

export const groundPlantingOrder = ["可种植", "种植园专用", "不能种植"] as const;

export interface SupplementalCatalogEntry {
  id: number | string;
  name: string;
  en: string;
  icon: string;
  category: string;
  planting?: (typeof groundPlantingOrder)[number];
  desc?: string;
  source?: string;
  group?: string;
  itemId?: number;
  relatedHref?: string;
  relatedLabel?: string;
  rewards?: { id: number; name: string; qty: number; icon?: string }[];
  choiceCount?: number;
}

export const supplementalEntryId = (id: SupplementalCatalogEntry["id"]) => `catalog-${id}`;

// 常见误记只参与检索，不更改物品名称或同名奖励的显示。
export function supplementalAlias(kind: string, id: number | string, name: string) {
  return kind === 'entertainment' && id === 90053 && name === '优美比波' ? '优美波比' : undefined;
}
