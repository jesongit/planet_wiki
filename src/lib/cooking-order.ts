import { inHomepageCodex } from "./codex-homepage";
import { compareCodexSuites } from "./codex-order";

export function orderCookingRecipes<Recipe extends { id: number; productId: number }>(recipes: readonly Recipe[]) {
  const codex = recipes.filter(({ productId }) => inHomepageCodex(productId, "cooking"))
    .sort((a, b) => compareCodexSuites(a.productId, b.productId) || a.productId - b.productId || a.id - b.id);
  const codexIds = new Set(codex.map(({ id }) => id));
  const entries = [...codex, ...recipes.filter(({ id }) => !codexIds.has(id)).sort((a, b) => a.id - b.id)];
  return { codexIds, entries };
}
