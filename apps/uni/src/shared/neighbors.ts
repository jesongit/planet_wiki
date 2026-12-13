export interface Gift {
  id: number;
  name: string;
  icon?: string;
  href?: string;
}

export interface GiftSelection {
  gift: Gift;
  neighborName: string;
  preference: "like" | "dislike";
  affinity?: number;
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
  foodCropComments?: { text: string }[];
  hasGiftPreference?: boolean;
  clientDetails?: { gift_preference?: unknown[] };
  decor: { id: number; title: string; diff: string; request: string; reqs?: { text: string }[]; hint?: string }[];
  decorImage?: string;
  stories: { group: number; title: string; body: string }[];
  storyImages?: string[];
}

export const preferenceFilters = ["有偏爱礼物", "有反感礼物", "有亲密度任务", "有家装委托"];
