import type { CodexFacts } from "./catalog";

export interface Ingredient {
  itemId: number;
  name: string;
  icon?: string;
  source: string;
  candidate: boolean;
}

export interface Recipe {
  id: number;
  productId: number;
  advanceRecipeId?: number | null;
  name: string;
  en: string;
  category?: string;
  typeCn: string;
  appliance: string;
  obtain: string;
  summary: string;
  source?: string;
  exactText: string;
  desc: string;
  icon: string;
  iconBig: string;
  regionFlavor: string;
  taste: string;
  clientTierCn: string;
  dishTags: string[];
  dishTagsMeatVeg: string[];
  nameVariants: { name: string }[];
  effects: { name: string }[];
  rewardGroupsText: string;
  baseStamina?: { points: number };
  productQualityRank?: number;
  price?: number;
  inHomepageCodex: boolean;
  codexFacts?: CodexFacts;
  ingredients: {
    slot: number;
    qty: number;
    rule: string;
    defaultId?: number;
    fixed?: boolean;
    unverified: boolean;
    options: Ingredient[];
  }[];
}

export interface OtherFood {
  id: number;
  name: string;
  icon?: string;
  points: number;
}

export interface CookingData {
  recipes: Recipe[];
  otherFoods: OtherFood[];
  starLevels: readonly [1, 2, 3, 4];
  proficiencyBonuses: number[];
}

export interface CookingPrices {
  ingredientPrices: Record<number, number | undefined>;
  ingredientBuyback?: Record<number, number | undefined>;
  proficiencyBonuses: number[];
}
