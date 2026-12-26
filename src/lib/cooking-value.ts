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
    profitRate: (price - cost) / cost,
    coinsPerStamina: stamina !== undefined && stamina > 0 ? price / stamina : undefined,
  };
}

type Furniture = {
  id: number; price?: number; craftable?: boolean;
  mats?: { id: number; qty: number; price?: number }[];
};

export function furnitureValue(item: Furniture, prices?: Record<number, number | undefined>) {
  const price = item.price ?? prices?.[item.id];
  let cost: number | undefined;
  if (item.craftable && item.mats?.length) {
    cost = 0;
    for (const mat of item.mats) {
      const unit = mat.price ?? prices?.[mat.id];
      if (unit === undefined || !(mat.qty > 0)) {
        cost = undefined;
        break;
      }
      cost += unit * mat.qty;
    }
  }
  const profit = price !== undefined && cost !== undefined ? price - cost : undefined;
  return { craftable: !!item.craftable, price, cost, profit, profitRate: profit !== undefined && cost ? profit / cost : undefined };
}

export function compareFurnitureValues(
  a: ReturnType<typeof furnitureValue>, b: ReturnType<typeof furnitureValue>,
  field: "price" | "cost" | "profit" | "profitRate", direction: number,
) {
  // 缺价的配方也排在不可制作之前，升降序仅影响有值条目。
  if (field !== "price" && a.craftable !== b.craftable) return a.craftable ? -1 : 1;
  return compareCookingValues(a[field], b[field], direction);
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
