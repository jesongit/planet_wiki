export function estimateCookingValue(
  stamina: number | undefined,
  ingredientCosts: readonly (number | undefined)[],
  proficiencyBonus: number,
) {
  if (!ingredientCosts.length || ingredientCosts.some((cost) => cost === undefined)) return undefined;

  const cost = ingredientCosts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  if (cost <= 0) return undefined;

  const price = cost * (10_000 + proficiencyBonus) / 10_000;
  return {
    price,
    profit: price - cost,
    coinsPerStamina: stamina !== undefined && stamina > 0 ? price / stamina : undefined,
  };
}

export const formatCookingPrice = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format;

export const formatCookingProfit = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
}).format;
