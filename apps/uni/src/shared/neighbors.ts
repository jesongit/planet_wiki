export interface Gift {
  id: number;
  name: string;
  icon?: string;
  href?: string;
}

export interface Neighbor {
  npcId: number;
  name: string;
  avatar: string;
  en?: string;
  birthday?: { month: number; day: number };
  encounterArea: string;
  encounterIsland?: { id: number; name: string };
  quotes: string[];
  prefs: { like: Gift[]; dislike: Gift[] };
  affinity: { tier: number; title: string; cond: string; hint: string; done: string }[];
  rewards: { itemId: number; itemName: string; kind: string; sourceText: string; icon?: string; href?: string }[];
  specialAbilities?: { text: string }[];
  decor: { id: number; title: string; diff: string; request: string }[];
  stories: { group: number; title: string; body: string }[];
}

export const preferenceFilters = ["有偏爱礼物", "有反感礼物", "有亲密度任务", "有家装委托"];
