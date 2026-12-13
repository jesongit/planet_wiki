import type { DesignItem } from "./decoration";

type Selection = { item: DesignItem | undefined; qty: number };

export function designMaterialList(selections: Selection[]): DesignItem["materials"] {
  const totals = new Map<number, DesignItem["materials"][number]>();
  for (const { item, qty } of selections) {
    if (item?.recipeId !== undefined) continue;
    for (const material of item?.materials ?? []) {
      const total = totals.get(material.id);
      if (total) total.qty += material.qty * qty;
      else totals.set(material.id, { ...material, qty: material.qty * qty });
    }
  }
  return Array.from(totals.values()).sort((a, b) => a.id - b.id);
}

export function designAcquisitionList(selections: Selection[]) {
  const totals = new Map<number, { name: string; qty: number; source: string; recipeHref?: string }>();
  for (const { item, qty } of selections) {
    if (!item || (item.craftable && item.recipeId === undefined)) continue;
    const total = totals.get(item.id);
    if (total) total.qty += qty;
    else if (item.recipeId !== undefined) {
      // 同类食材可替换，只统计需要烹饪的成品。
      totals.set(item.id, { name: item.name, qty, source: "烹饪", recipeHref: `/cooking/#recipe-${item.recipeId}` });
    } else totals.set(item.id, { name: item.name, qty, source: item.sources.join("；") || "来源待确认" });
  }
  return [...totals.values()];
}
