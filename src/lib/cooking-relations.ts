import { drinkUpgrades } from './drink-upgrades.ts';

// 客户端表 128 各菜类的十档共用一个盛宴成品。这里只保存关联键，
// 名称和配方编号一律从当前图鉴取，避免为卡片额外下载整份烹饪专题。
const feastProducts = new Map<string, number>([
  ['炖菜', 2040020], ['烧烤', 2040021], ['主食', 2040022], ['炒菜', 2040023],
  ['甜点', 2040024], ['汤羹', 2040025], ['炸物', 2040026], ['饮品', 2040027],
]);

type Dish = { id: number; name: string; productId: number; dishTags?: readonly string[]; productQualityRank?: number | null };

export function linkFeasts<T extends Dish>(recipes: T[]) {
  const upgrades = drinkUpgrades(recipes);
  const products = new Map(recipes.map(row => [row.productId, row]));
  return recipes.map(recipe => {
    const category = recipe.dishTags?.length === 1 ? recipe.dishTags[0] : undefined;
    const product = category && feastProducts.get(category);
    const target = product && products.get(product);
    const verified = target && target.dishTags?.length === 1 && target.dishTags[0] === category ? target : undefined;
    const feast = verified && verified.id !== recipe.id ? { id: verified.id, name: verified.name } : undefined;
    const upgrade = upgrades.get(recipe.id);
    const advances = upgrade?.direction === 'to' ? [...upgrade.targets] : [];
    if (feast) advances.push(feast);
    const origins = upgrade?.direction === 'from' ? upgrade.targets : [];
    return { ...recipe, advances, origins, feast, feastCategory: verified?.id === recipe.id ? category : undefined };
  });
}
