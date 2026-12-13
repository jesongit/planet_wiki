import data from "@/data/decoration.json" with { type: "json" };
import { codexHasDaily, loadCodexFacts } from "./codex";
import { furnitureMaterialTags } from "./furniture-properties";
import { load, questTitles } from "./wiki";

export interface DesignItem {
  id: number;
  name: string;
  craftable: boolean;
  recipeId?: number;
  sources: string[];
  icon?: string;
  themeTags?: string[];
  shopPrice?: number;
  materials: { id: number; name: string; qty: number; icon?: string | null }[];
}

interface Requirement {
  qty: number;
  itemId?: number;
  tagId?: number;
  category?: string;
  on?: string;
  size?: string;
  examples?: number[];
  previewQty?: number;
  required?: boolean;
}

const homeCategories: Record<number, { label: string; ids: number[] } | undefined> = data.homeCategories;
const habitatCandidates: Record<string, number[] | undefined> = data.habitatCandidates;
const itemNames: Record<number, string | undefined> = data.itemNames;
const collator = new Intl.Collator("zh-CN", { numeric: true });

export function loadDecorationGuide() {
  const furniture = new Map(load("furniture").items.map((item) => [item.id, item]));
  const codex = new Map(load("codex").map((item) => [item.id, item]));
  const materials = load("materials");
  const recipes = new Map(load("cooking").map((recipe) => [recipe.productId, recipe]));
  const garden = load("gardening");
  const gathering = new Map(garden.gathering.map((item) => [item.id, item]));
  const neighbors = new Map(load("neighbors").map((neighbor) => [neighbor.npcId, neighbor.name]));
  const facts = loadCodexFacts();
  const shopPrices = new Map<number, number>();
  for (const { itemId, rawField10: price } of load("shop").rows) {
    if (price > 0 && price < (shopPrices.get(itemId) ?? Infinity)) shopPrices.set(itemId, price);
  }
  const tasksByItem = new Map<number, Set<string>>();
  for (const task of load("quests").tasks) {
    if (!task.title) continue;
    for (const { items } of task.rewardGroups) {
      for (const { itemId } of items) {
        const titles = tasksByItem.get(itemId) ?? new Set<string>();
        titles.add(task.title);
        tasksByItem.set(itemId, titles);
      }
    }
  }
  const grownItems = new Map<number, { icon?: string; source: string }>();
  for (const { seedName, variants } of garden.crops) {
    for (const { plantId, fruitId, icon } of variants) {
      if (plantId) grownItems.set(plantId, { source: `种植${seedName}` });
      if (fruitId) grownItems.set(fruitId, { icon, source: `种植${seedName}后收获` });
    }
  }
  for (const { plantId, source } of garden.flowers) {
    if (source) grownItems.set(plantId, { source });
  }
  const items: Record<number, DesignItem> = {};
  function addItem(id: number): DesignItem | undefined {
    if (items[id]) return items[id];
    const item = furniture.get(id);
    const entry = codex.get(id);
    const recipe = recipes.get(id);
    const material = materials[id];
    const gathered = gathering.get(id);
    const name = item?.name || entry?.name || recipe?.name || material?.name || gathered?.name || itemNames[id];
    if (!name) return undefined;
    const craftable = Boolean(item?.craftable || item?.mats.length || recipe);
    const grown = grownItems.get(id);
    const sources = new Set<string>();
    if (!craftable) {
      const fact = facts.get(id);
      const titles = new Set(tasksByItem.get(id));
      for (const { taskId } of item?.questSources ?? []) {
        const title = questTitles.get(taskId);
        if (title) titles.add(title);
      }
      for (const title of titles) sources.add(`备忘事项 · ${title}`);
      const daily = fact && codexHasDaily(fact);
      const directSource = item?.prodSource || item?.source || material?.source || gathered?.source || grown?.source;
      for (const source of [
        ...(fact?.sources ?? []),
        ...(directSource ?? "").split(/[；\n]/),
        ...(item?.neighborSources ?? []).map(({ sourceText }) => sourceText),
      ]) {
        const text = source.trim();
        if (text && !(titles.size && text === "完成相关备忘事项") && !(daily && text === "格连商店购买")) sources.add(text);
      }
      if (daily) sources.add("格连商店 · 每日刷新货架");
    }
    return items[id] = {
      id, name, craftable, recipeId: recipe?.id, sources: [...sources],
      themeTags: item && [...new Set([
        ...(item.furnitureDetails?.defaultColorTags ?? []),
        ...furnitureMaterialTags(item.furnitureDetails),
      ])],
      shopPrice: shopPrices.get(id),
      icon: item?.icon || entry?.icon || recipe?.icon || material?.icon || gathered?.icon || grown?.icon,
      materials: item?.mats.map(({ id, name, qty, icon }) => ({ id, name, qty, icon: icon || materials[id]?.icon })) ?? [],
    };
  }

  const candidates: Record<string, number[]> = {};
  function getRequirement(rule: Requirement): Requirement & { label: string; candidateKey?: string } {
    if (rule.itemId !== undefined) {
      return { ...rule, label: addItem(rule.itemId)?.name ?? `物品 ${rule.itemId}` };
    }
    const homeCategory = rule.tagId === undefined ? undefined : homeCategories[rule.tagId];
    const label = homeCategory?.label ?? rule.category?.replace("&", " · ") ?? `家具类型 ${rule.tagId}（待确认）`;
    const key = rule.tagId !== undefined ? `home-${rule.tagId}`
      : rule.size ? `${rule.category}-${rule.size}` : rule.category!;
    if (candidates[key] === undefined) {
      // Size-restricted requirements use the explicitly configured preview examples.
      const ids = rule.tagId !== undefined ? homeCategory?.ids ?? []
        : rule.size ? data.habitat.flatMap(({ requirements }) => requirements)
          .filter((row) => row.category === rule.category && row.size === rule.size).flatMap((row) => row.examples ?? [])
        : habitatCandidates[rule.category ?? ""] ?? [];
      candidates[key] = [...new Set(ids)].filter((id) => addItem(id))
        .sort((a, b) => collator.compare(items[a].name, items[b].name) || a - b);
    }
    return { ...rule, label, candidateKey: key };
  }
  const plans = [
    ...data.home.map((plan) => ({
      ...plan, neighbor: neighbors.get(plan.npcId), requirements: plan.requirements.map(getRequirement),
    })),
    ...data.habitat.map((plan) => ({
      ...plan, kind: "habitat", request: "", theme: [], neighbor: undefined,
      requirements: plan.requirements.map(getRequirement),
    })),
  ];
  return { plans, items, candidates };
}
