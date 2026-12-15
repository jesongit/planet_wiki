interface Flower { id: number; name: string; quality: string }
export interface Hair {
  colors: { name: string }[];
  modes: { name: string; exchangeCost: number; exchangeName: string; description: string }[];
  flowers: Flower[];
  exchangeFlowers: Flower[];
  notes: string[];
}

export function findFlowers(rows: Flower[], text: string, quality: string) {
  const term = text.trim();
  return rows.filter(row => (!quality || row.quality === quality) &&
    (row.name.includes(term) || String(row.id).includes(term)));
}
