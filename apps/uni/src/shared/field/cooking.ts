interface Recipe {
  id: number; productId: number; name: string; category: string; appliance: string; stamina: number;
}
export interface Cooking {
  stages: { name: string; bonusPercent: number; unlock: string | null }[];
  categories: { name: string; miracleProductId: number | null }[];
  recipes: Recipe[];
  notes: string[];
}

// 基价按整枚碎钱输入，先乘整数再除以 100，保留未取整的加成。
export function estimatePrice(text: string, percent: number) {
  const base = Number(text);
  if (!/^\d+$/.test(text.trim()) || base <= 0 || !Number.isSafeInteger(base * (100 + percent))) return null;
  return { added: base * percent / 100, total: base * (100 + percent) / 100 };
}

export function recipeIndex(data: Cooking) {
  const products = new Map(data.recipes.map(recipe => [recipe.productId, recipe]));
  const feasts = new Map(data.categories.map(row => [row.name, row.miracleProductId === null ? undefined : products.get(row.miracleProductId)]));
  return data.recipes.map(recipe => {
    const feast = feasts.get(recipe.category);
    return { ...recipe, feast: feast === recipe ? undefined : feast };
  });
}
