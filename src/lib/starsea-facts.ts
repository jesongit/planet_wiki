import { creatureQuality } from './creature-quality.ts';
import { cropQuality, itemQuality } from './catalog-quality.ts';
import { islandResourceGroups, type IslandResources } from './starsea-travel.ts';

type Catalog = {
  creatures: { id: number; region?: string; codexStarScores?: { rank?: number; dataRevision: number } }[];
  gardening: {
    gathering: { id: number; quality?: { tier: string } }[];
    flowers: { materialId: number; quality?: { code: string } }[];
    crops: { variants: { fruitId: number; rankCode?: string; formCode?: string }[] }[];
  };
  consignmentCatalog?: { items: readonly { id: number; qualityRank?: number }[] };
};

// 地区按图鉴原文精确匹配，带分区前缀的记录不属于这两类。
export function islandFacts({ creatures, gardening, consignmentCatalog }: Catalog) {
  const species = new Map(creatures.map(row => [row.id, row]));
  const tiers = new Map<number, string>();
  for (const row of consignmentCatalog?.items ?? []) {
    const quality = itemQuality(row.qualityRank);
    if (quality) tiers.set(row.id, quality.tier);
  }
  for (const row of gardening.gathering) if (row.quality) tiers.set(row.id, row.quality.tier);
  for (const row of gardening.flowers) if (row.quality) tiers.set(row.materialId, row.quality.code);
  for (const crop of gardening.crops) for (const fruit of crop.variants) {
    const quality = cropQuality(fruit);
    if (quality) tiers.set(fruit.fruitId, quality.tier);
  }
  return (island: { resources?: IslandResources; islandType?: string; themeRaw?: string }) => {
    const { resources, islandType, themeRaw } = island;
    const theme = themeRaw?.replace(/^覆雪\./, '');
    for (const [group] of islandResourceGroups) {
      for (const item of resources?.[group] ?? []) {
        if (item.id == null) continue;
        const creature = group === 'creatures' ? species.get(item.id) : undefined;
        const quality = creature ? creatureQuality(creature.codexStarScores)?.tier : tiers.get(item.id);
        if (quality) item.tier = quality;
        if (item.referenceOnly) continue;
        const region = creature?.region;
        if (region === '星屿特产' || region === '沐雪季星屿特产') {
          item.specialty = region;
        } else if (group === 'plants' && islandType?.startsWith('特产岛') && theme && (item.name === theme || item.name === `${theme}树`)) {
          item.specialty = `特产岛 · ${theme}`;
        }
      }
    }
  };
}
