export interface Homes {
  currency: string;
  levels: { level: number; name: string; outdoor: string; indoor: string; requiredScore: number | null; cost: number | null; cumulativeCost: number }[];
  criteria: { name: string; cap: number | null; perUnit: number | null; tiers: { threshold: number; points: number }[] }[];
  notes: string[];
}

export function upgrade(levels: Homes['levels'], current: number, target: number) {
  const from = levels.find(row => row.level === current);
  const to = levels.find(row => row.level === target);
  if (!from || !to || current > target) return null;
  return { from, to, remaining: to.cumulativeCost - from.cumulativeCost };
}
