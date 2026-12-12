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

function cookingFormatter(signed: boolean) {
  if (typeof Intl !== "undefined" && typeof Intl.NumberFormat === "function") {
    return new Intl.NumberFormat("zh-CN", {
      maximumFractionDigits: 2, signDisplay: signed ? "exceptZero" : "auto",
    }).format;
  }
  return (value: number) => {
    const rounded = Number(value.toFixed(2));
    const [whole, fraction] = String(rounded).split(".");
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (signed && rounded > 0 ? "+" : "") + grouped + (fraction ? `.${fraction}` : "");
  };
}

export const formatCookingPrice = cookingFormatter(false);
export const formatCookingProfit = cookingFormatter(true);
