// 客户端 1831493，表 125 字段 0 → 56。仅收录核实过的蓝色饮品到紫色饮品的配方编号。
const groups: [number, number[]][] = [
  [2110101, [2110100, 2110102, 2110111, 2110119, 2110118]],
  [2110106, [2110103, 2110109, 2110114]],
  [2110104, [2110105, 2110107, 2110108]],
  [2110115, [2110112]],
];

type Link = { id: number; name: string };
type Drink = Link & { productQualityRank?: number | null; dishTags?: readonly string[] };

export function drinkUpgrades(recipes: readonly Drink[]) {
  const drinks = new Map(recipes.filter(row => row.dishTags?.includes('饮品')).map(row => [row.id, row]));
  const links = new Map<number, { direction: 'to' | 'from'; targets: Link[] }>();
  for (const [id, sources] of groups) {
    const product = drinks.get(id);
    if (product?.productQualityRank !== 2) continue;
    const from: Link[] = [];
    for (const key of sources) {
      const base = drinks.get(key);
      if (base?.productQualityRank !== 1) continue;
      from.push({ id: key, name: base.name });
      links.set(key, { direction: 'to', targets: [{ id, name: product.name }] });
    }
    if (from.length) links.set(id, { direction: 'from', targets: from });
  }
  return links;
}
