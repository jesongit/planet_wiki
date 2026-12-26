import legacyAdvances from '../data/recipe-advances-1.2.json' with { type: 'json' };

// 客户端表 128 各菜类的十档共用一个盛宴成品。这里只保存关联键，
// 名称和配方编号一律从当前图鉴取，避免为卡片额外下载整份烹饪专题。
const feastProducts = new Map<string, number>([
  ['炖菜', 2040020], ['烧烤', 2040021], ['主食', 2040022], ['炒菜', 2040023],
  ['甜点', 2040024], ['汤羹', 2040025], ['炸物', 2040026], ['饮品', 2040027],
]);

type Link = { id: number; name: string };
type Dish = Link & { productId: number; dishTags?: readonly string[]; advanceRecipeId?: number | null };
const ref = ({ id, name }: Link) => ({ id, name });

export function linkFeasts<T extends Dish>(recipes: T[]) {
  // 旧版静态页和 1.2 资料没有进阶字段，使用客户端 1885934 表 125 自动导出的兼容快照。
  // 新版即使删除全部关系也以当期数据为准，不能逐条回填旧值。
  const legacy: Record<number, number> = legacyAdvances;
  const useLegacy = !recipes.some(row => row.advanceRecipeId !== undefined);
  const byId = new Map(recipes.map(row => [row.id, row]));
  const upgrades = new Map<number, Link>();
  const sources = new Map<number, Link[]>();
  for (const recipe of recipes) {
    const id = useLegacy ? legacy[recipe.id] : recipe.advanceRecipeId;
    const target = id && byId.get(id);
    if (!target || target.id === recipe.id) continue;
    upgrades.set(recipe.id, ref(target));
    const origins = sources.get(target.id) ?? [];
    origins.push(ref(recipe));
    sources.set(target.id, origins);
  }
  const products = new Map(recipes.map(row => [row.productId, row]));
  return recipes.map(recipe => {
    const category = recipe.dishTags?.length === 1 ? recipe.dishTags[0] : undefined;
    const product = category && feastProducts.get(category);
    const target = product && products.get(product);
    const verified = target && target.dishTags?.length === 1 && target.dishTags[0] === category ? target : undefined;
    const feast = verified && verified.id !== recipe.id ? { id: verified.id, name: verified.name } : undefined;
    const upgrade = upgrades.get(recipe.id);
    const advances = upgrade ? [upgrade] : [];
    if (feast && feast.id !== upgrade?.id) advances.push(feast);
    const origins = sources.get(recipe.id) ?? [];
    return { ...recipe, advances, origins, feast, feastCategory: verified?.id === recipe.id ? category : undefined };
  });
}
