type Quantity = { name: string; qty: number };

export function materialsShareText(items: readonly Quantity[], materials: readonly Quantity[]): string {
  if (!items.length || !materials.length) return "";
  return [
    "📋 星布谷地｜制作材料",
    "制作物品",
    ...items.map(({ name, qty }) => `${name} x${qty}`),
    "",
    "材料清单",
    ...materials.map(({ name, qty }) => `${name} ×${qty}`),
  ].join("\n");
}
