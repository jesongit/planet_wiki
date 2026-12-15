export interface Named { id: number; name: string }
export interface Currency extends Named { desc: string; sources: string[]; uses: string[] }
export interface Economy {
  currencies: Currency[];
  fishPrices: Record<string, number>;
  wardrobe: { currencyId: number; items: { itemId: number; name: string; price: number }[] };
}
export type Section = 'currency' | 'wardrobe' | 'fish';
export function findSection(data: Economy, id: string): Section | undefined {
  if (!/^[1-9]\d{0,14}$/.test(id)) return;
  if (data.fishPrices[id] !== undefined) return 'fish';
  if (data.wardrobe.items.some(item => item.itemId === Number(id))) return 'wardrobe';
  if (data.currencies.some(item => item.id === Number(id))) return 'currency';
}
export function matching<T extends Named>(rows: T[], term: string) {
  const query = term.trim().replace(/^#/, '');
  return rows.filter(row => /^\d+$/.test(query) ? row.id === Number(query) : row.name.includes(query));
}
export function fishRows(data: Economy, creatures: Named[]) {
  const names = new Map(creatures.map(row => [String(row.id), row.name]));
  return Object.entries(data.fishPrices).map(([id, price]) => ({
    id: Number(id), price, name: names.get(id) || '鱼名待补充',
  }));
}
