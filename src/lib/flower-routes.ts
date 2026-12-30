import { petunia } from "./flower-recipes.ts";

type Recipe = { parentA: number; parentB: number; result: number };
type RouteGroup<T> = { species: string; routes: { goal: T; steps: T[][] }[] };

// 每个最终目标一条路线，按亲本先后列出所有前置步骤。
export function cultivationRoutes<T extends { plantId: number }>({ flowers, flowerRecipes }: {
  flowers: T[];
  flowerRecipes: { species: string; recipes: Recipe[] }[];
}): RouteGroup<T>[] {
  const plants = new Map(flowers.map(flower => [flower.plantId, flower]));
  return [...flowerRecipes].sort((a, b) => Number(b.species === "百子莲") - Number(a.species === "百子莲"))
    .map(({ species, recipes }) => {
      const results = new Map(recipes.map(row => [row.result, row]));
      const parents = new Set(recipes.flatMap(row => [row.parentA, row.parentB]));
      const routes = recipes.filter(row => !parents.has(row.result)).map(({ result }) => {
        const steps = new Map<number, Recipe>();
        function visit(id: number) {
          const step = results.get(id);
          if (!step || steps.has(id)) return;
          steps.set(id, step);
          visit(step.parentA);
          visit(step.parentB);
        }
        visit(result);
        return { goal: plants.get(result)!, steps: [...steps.values()].reverse().map(row =>
          [row.parentA, row.parentB, row.result].map(id => plants.get(id)!)) };
      });
      return { species, routes };
    });
}

// data-11 及更早的路线分片不含矮牵牛。仅从同版图鉴补齐，不能改写缓存或覆盖新配方。
export async function withPetuniaRoutes<T extends { plantId: number; species: string; flowerInHomepageCodex: boolean }>(
  groups: RouteGroup<T>[], loadGarden: () => Promise<{ flowers: T[] }>,
) {
  if (groups.some(group => group.species === petunia.species)) return groups;
  const garden = await loadGarden().catch(() => undefined);
  if (!garden) return groups;
  const flowers = garden.flowers.filter(flower => flower.flowerInHomepageCodex && flower.species === petunia.species);
  const ids = new Set(flowers.map(flower => flower.plantId));
  if (!petunia.recipes.every(step => step.every(id => ids.has(id)))) return groups;
  const recipes = petunia.recipes.map(([parentA, parentB, result]) => ({ parentA, parentB, result }));
  return groups.concat(cultivationRoutes({ flowers, flowerRecipes: [{ species: petunia.species, recipes }] }));
}
