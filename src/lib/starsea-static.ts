import { load } from './wiki.ts';
import { islandFacts } from './starsea-facts.ts';
import { consignmentCatalog } from './consignment.ts';
import { itemQuality } from './catalog-quality.ts';
import { flowerCards } from './flower-catalog.ts';

export function staticIslandResources() {
  const rows = structuredClone(load('starsea-travel'));
  const resources = new Map(rows.map(row => [row.id, row]));
  const { islandTypes } = load('starsea-map');
  const ranks = new Map(load('codex').filter(row => row.category === 'materials').map(row => [row.id, row.materialQualityRank]));
  const garden = load('gardening');
  const enrich = islandFacts({ creatures: load('creatures'), consignmentCatalog: { items: consignmentCatalog },
    gardening: { crops: garden.crops, flowers: flowerCards, gathering: garden.gathering.map(row => ({ id: row.id, quality: itemQuality(ranks.get(row.id)) })) } });
  for (const { id, themeRaw } of load('world').islands) {
    enrich({ resources: resources.get(id), themeRaw, islandType: islandTypes?.[id] });
  }
  return resources;
}
