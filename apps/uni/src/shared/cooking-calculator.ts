import type { CookingData, CookingPrices, Recipe } from "./cooking";

type Dish = Pick<Recipe, "id" | "productId" | "name" | "en" | "icon" | "category" | "appliance" |
  "clientTierCn" | "productQualityRank" | "inHomepageCodex" | "baseStamina" | "effects" | "nameVariants">;
type IngredientSlot = Recipe["ingredients"][number];
type SlotInfo = Pick<IngredientSlot, "slot" | "rule" | "fixed">;
type Option = { name: string; icon?: string; price?: number; cost?: number; baseValue?: number };
export type Slot = SlotInfo & { options: Option[] };
export type CalculatorRow = Dish & { slots: Slot[] };
export interface CookingCalculator {
  proficiencyBonuses: number[];
  recipes: (Dish & { slots: (SlotInfo & { group: number })[] })[];
  options: Option[];
  optionGroups: number[][];
}

export function ingredientChoices({ options, qty }: IngredientSlot, prices?: CookingPrices) {
  return options.filter(({ itemId }) => itemId !== 48004 && itemId !== 48005).map(item => {
    const price = prices?.ingredientPrices[item.itemId];
    const buyback = (prices?.ingredientBuyback ?? prices?.ingredientPrices)?.[item.itemId];
    return { ...item, price, cost: price === undefined ? undefined : price * qty,
      baseValue: buyback === undefined ? undefined : buyback * qty };
  });
}

export function recipeIngredients(recipe: Recipe, prices?: CookingPrices, selected?: Record<number, number>) {
  return recipe.ingredients.map(slot => {
    const options = ingredientChoices(slot, prices);
    // 配方未指定默认食材时优先展示有报价的选项，保留用户手动选择。
    const index = selected?.[slot.slot] ?? Math.max(0, options.findIndex(item => slot.defaultId == null
      ? item.cost !== undefined && item.baseValue !== undefined : item.itemId === slot.defaultId));
    return { slot: slot.slot, rule: slot.rule, fixed: slot.fixed, options, index, current: options[index] };
  });
}

function sortedOptions(slot: IngredientSlot, prices: CookingPrices) {
  const { defaultId } = slot;
  return ingredientChoices(slot, prices)
    .map(({ itemId, name, icon, price, cost, baseValue }) => ({ itemId, name, icon, price, cost, baseValue }))
    .sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity) ||
    Number(b.itemId === defaultId) - Number(a.itemId === defaultId) || a.itemId - b.itemId);
}

// Full data remains the H5 source and the fallback for pre-index manifests.
export function fullCalculatorRows({ recipes }: CookingData, prices: CookingPrices) {
  return recipes.map(recipe => ({ ...recipe, slots: recipe.ingredients.map(ingredient => ({
    slot: ingredient.slot, rule: ingredient.rule, fixed: ingredient.fixed,
    options: sortedOptions(ingredient, prices),
  })) }));
}

export function buildCookingCalculator({ recipes }: CookingData, prices: CookingPrices): CookingCalculator {
  const { proficiencyBonuses } = prices;
  const options: Option[] = [];
  const optionGroups: number[][] = [];
  const optionIds = new Map<string, number>();
  const groupIds = new Map<string, number>();
  function groupFor(ingredient: IngredientSlot) {
    // Cost depends on quantity. Equal-price ordering can depend on the slot's default.
    const ids = sortedOptions(ingredient, prices).map(({ name, icon, price, cost, baseValue }) => {
      const option = { name, icon, price, cost, baseValue };
      const key = JSON.stringify(option);
      if (!optionIds.has(key)) optionIds.set(key, options.push(option) - 1);
      return optionIds.get(key)!;
    });
    const key = ids.join(",");
    if (!groupIds.has(key)) groupIds.set(key, optionGroups.push(ids) - 1);
    return groupIds.get(key)!;
  }
  return { proficiencyBonuses, options, optionGroups, recipes: recipes.map(({ id, productId, name, en, icon,
    category, appliance, clientTierCn, productQualityRank, inHomepageCodex, baseStamina, effects, nameVariants, ingredients }) => ({
    id, productId, name, en, icon, category, appliance, clientTierCn, productQualityRank, inHomepageCodex,
    baseStamina: baseStamina && { points: baseStamina.points },
    effects: effects.map(({ name }) => ({ name })), nameVariants: nameVariants.map(({ name }) => ({ name })),
    slots: ingredients.map(ingredient => ({ slot: ingredient.slot, rule: ingredient.rule,
      fixed: ingredient.fixed || undefined, group: groupFor(ingredient) })),
  })) };
}

export function calculatorRows({ recipes, optionGroups, options }: CookingCalculator): CalculatorRow[] {
  const groups = optionGroups.map(ids => ids.map(id => options[id]));
  return recipes.map(recipe => ({ ...recipe, slots: recipe.slots.map(({ group, ...slot }) => ({ ...slot, options: groups[group] })) }));
}
