interface Item { id: number; name: string }
interface Reward extends Item { itemId: number; qty: number | null }
export interface Route {
  npcId: number;
  name: string;
  totalCost: number;
  levels: { level: number; cost: number; cumulativeCost: number; rewards: Reward[] }[];
}
export interface Souvenirs {
  season: string;
  routes: Route[];
  currency: Item;
  bell: Item;
  exchanges: (Reward & { cost: number })[];
  notes: string[];
  totalCost: number;
}

export function remainingCost(route: Route, done: number, target: number) {
  if (![done, target].every(n => Number.isInteger(n) && n >= 0 && n <= route.levels.length) || done > target) return null;
  return route.levels.slice(done, target).reduce((sum, step) => sum + step.cost, 0);
}

export function rewardText(reward: Reward) {
  return reward.qty === null ? `${reward.name}（数量未知）` : `${reward.name} ×${reward.qty}`;
}
