import type { CookingData, Ingredient, Recipe } from './cooking';

export function buildRecipeIndex(data: CookingData) {
  const groups: Ingredient[][] = [];
  const ids = new Map<string, number>();
  function optionGroup(options: Ingredient[]) {
    const items = options.map(({ itemId, name, icon, source, candidate }) => ({ itemId, name, icon, source, candidate }));
    const key = JSON.stringify(items);
    const found = ids.get(key);
    if (found !== undefined) return found;
    ids.set(key, groups.length);
    return groups.push(items) - 1;
  }
  const recipes = data.recipes.map((r: Recipe) => {
    const { id, productId, name, en, category, typeCn, appliance, obtain, summary, source, exactText, desc,
      icon, iconBig, regionFlavor, taste, clientTierCn, dishTags, dishTagsMeatVeg, rewardGroupsText, baseStamina,
      productQualityRank, price, inHomepageCodex, codexFacts, advanceRecipeId } = r;
    return { id, productId, name, en, category, typeCn, appliance, obtain, summary, source, exactText, desc,
      icon, iconBig, regionFlavor, taste, clientTierCn, dishTags, dishTagsMeatVeg, rewardGroupsText, baseStamina,
      productQualityRank, price, inHomepageCodex, codexFacts, advanceRecipeId,
      nameVariants: r.nameVariants.map(({ name }) => ({ name })), effects: r.effects.map(({ name }) => ({ name })),
      ingredients: r.ingredients.map(({ options, ...slot }) => ({ ...slot, group: optionGroup(options) })),
    };
  });
  return { recipes, groups, otherFoods: data.otherFoods.map(({ id, name, icon, points }) => ({ id, name, icon, points })),
    starLevels: data.starLevels, proficiencyBonuses: data.proficiencyBonuses };
}

export function restoreRecipes(data: ReturnType<typeof buildRecipeIndex> | CookingData): CookingData {
  if (!('groups' in data)) return data;
  const { groups, recipes, ...other } = data;
  return { ...other, recipes: recipes.map(row => ({ ...row, ingredients: row.ingredients.map(({ group, ...slot }) => ({ ...slot, options: groups[group] })) })) };
}
