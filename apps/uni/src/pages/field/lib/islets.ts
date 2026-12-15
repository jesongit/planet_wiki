interface Resource { id: number; name: string }
export interface Islet {
  id: number;
  name: string;
  region: string;
  weights: number[];
  creatures: Resource[];
  resources: Resource[];
}
export interface Islets {
  landing: { itemId: number; name: string; quantity: number };
  islands: Islet[];
}

export const regionName = (region: string) => region === 'NPC' ? '友邻邂逅' : region;
export const perPage = 8;

export function searchIslets(islands: Islet[], region: string, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return islands.filter(island => {
    if (region && region !== island.region) return false;
    if (!terms.length) return true;
    const labels = [island.name, regionName(island.region), island.region,
      ...island.creatures.map(item => item.name), ...island.resources.map(item => item.name)];
    return terms.every(term => String(island.id) === term.replace(/^#/, '') || labels.some(label => label.toLowerCase().includes(term)));
  });
}
