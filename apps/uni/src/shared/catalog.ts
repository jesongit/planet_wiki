import { catalogPageHref, catalogPageSize, type CatalogKind } from "../../../../src/lib/catalog-page";
import { itemQuality } from "../../../../src/lib/catalog-quality";
import type { OptionCard } from "../../../../src/lib/filter-options";

export type { CatalogKind };

export interface CodexFacts {
  points?: number;
  suite?: { name: string };
  activity?: string;
  sources: string[];
  objectives: string[];
  milestones: string[];
  researchPools: string[];
  extra: [string, string][];
}

export const catalogTitles = { furniture: "家具", appearance: "服饰" };
export const furnitureFacets = ["subcategory", "color", "material"] as const;
export const catalogEntryHref = (kind: CatalogKind, id: number, index: number) =>
  catalogPageHref(kind, Math.floor(index / catalogPageSize) + 1) + `#item-${id}`;

export interface ItemSummary {
  id: number;
  name: string;
  en?: string;
  icon?: string;
  source?: string;
}

export interface CatalogItem extends ItemSummary {
  tag: string;
  tag2?: string;
  category?: string;
  catalogCategory?: string;
  group?: string;
  craftable?: boolean;
  price?: number;
  setId: number | null;
  setName: string;
  decorQualityRank?: number;
  inHomepageCodex: boolean;
  catalogRank?: number;
  filterValues?: Record<(typeof furnitureFacets)[number], string>;
  propertyTags?: { text: string; tone: string }[];
  acquire?: string[];
  acquirePending?: boolean;
  daily?: boolean;
  shopTitle?: string;
  mats?: CatalogDetail["mats"];
  chunk: number;
}

export interface CatalogDetail extends ItemSummary {
  iconBig?: string;
  desc: string;
  cardName?: string;
  cardSource?: string;
  prodSource?: string;
  tvPage?: string;
  mats?: { id: number; name: string; qty: number; price?: number; icon?: string | null }[];
  questSources?: { taskId: number; qty: number }[];
  questTitles?: { id: number; title: string }[];
  neighborSources?: { npcId: number; label: string; href: string; sourceText: string }[];
  furnitureDetails?: { size?: { width: number; depth: number }; materialDisplayTags?: string[]; defaultColorTags?: string[] };
  appearanceDetails?: { styleTags?: string[]; materialTags?: string[]; defaultColorTags?: string[] };
  codexFacts?: CodexFacts;
}

export interface CatalogSet extends ItemSummary {
  desc: string;
  iconBig?: string;
  decorQualityRank?: number;
  members: ItemSummary[];
  outsideCount?: number;
  frames?: string[];
}

export const catalogOrder = (a: CatalogItem, b: CatalogItem) =>
  (a.catalogRank ?? Infinity) - (b.catalogRank ?? Infinity) || Number(b.inHomepageCodex) - Number(a.inHomepageCodex) || a.id - b.id;

export const catalogCategory = (item: CatalogItem) => item.catalogCategory || item.category || item.group;
// 套装页只保留成员的索引行，跳转位置仍按完整图鉴的默认排序计算。
export function catalogSetMembers(kind: CatalogKind, members: ItemSummary[], items: CatalogItem[]) {
  const ids = new Set(members.map(member => member.id));
  const indexed = new Map<number, { item: CatalogItem; href: string }>();
  if (items.length) {
    const ordered = [...items].sort(catalogOrder);
    for (const [position, item] of ordered.entries()) {
      if (!ids.has(item.id)) continue;
      indexed.set(item.id, { item, href: catalogEntryHref(kind, item.id, position) });
      if (indexed.size === ids.size) break;
    }
  }
  return members.map(member => {
    const row = indexed.get(member.id);
    const item = row?.item;
    return {
      id: member.id, name: member.name, source: member.source, icon: member.icon || item?.icon, summary: item, href: row?.href,
      tier: itemQuality(item?.decorQualityRank)?.tier,
      tierLabel: item && (kind === "furniture" ? item.group : catalogCategory(item)),
    };
  });
}

export const catalogQuality = (item: CatalogItem) => itemQuality(item.decorQualityRank)?.label;
export const catalogFacets = (item: CatalogItem): OptionCard => ({
  category: catalogCategory(item), quality: catalogQuality(item), group: item.group, ...item.filterValues,
});
export const catalogTags = (item: CatalogItem) =>
  [...new Set([item.tag, item.tag2].join(",").split(/[,，、]/).map(tag => tag.trim()).filter(Boolean))];
export const uniqueOptions = (values: (string | undefined)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))];
