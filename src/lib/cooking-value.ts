export function estimateCookingValue(
  stamina: number | undefined,
  ingredients: readonly ({ cost?: number; baseValue?: number } | undefined)[],
  proficiencyBonus: number,
) {
  let cost = 0;
  let base = 0;
  for (const ingredient of ingredients) {
    if (ingredient?.cost === undefined || ingredient.baseValue === undefined) return undefined;
    cost += ingredient.cost;
    base += ingredient.baseValue;
  }
  if (base <= 0 || cost <= 0) return undefined;

  const price = base * (10_000 + proficiencyBonus) / 10_000;
  return {
    cost,
    price,
    profit: price - cost,
    coinsPerStamina: stamina !== undefined && stamina > 0 ? price / stamina : undefined,
  };
}

export function compareCookingValues(left: number | undefined, right: number | undefined, direction: number) {
  if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
  return (left - right) * direction;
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
