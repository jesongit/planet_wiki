import { creatureCodexFacts } from "../apps/uni/src/shared/creatures.ts";
import { loadCodexFacts } from "../src/lib/codex.ts";
import { codexHubEntries, flowerInHomepageCodex, homepageMetrics, homepageOtherIds, inHomepageCodex } from "../src/lib/codex-homepage.ts";
import { appearanceCatalogCategory, furnitureCatalogCategory } from "../src/lib/catalog-order.ts";
import { itemQuality } from "../src/lib/catalog-quality.ts";
import { codexSuiteId } from "../src/lib/codex-order.ts";
import { cookingCategoryOrder } from "../src/lib/filter-config.ts";
import { flowerCards, flowerRouteGroups } from "../src/lib/flower-catalog.ts";
import { neighborGiftHref } from "../src/lib/neighbor-gifts.ts";
import { shopProducts, shopShelfTabs } from "../src/lib/shop-catalog.ts";
import { SITE_NAME } from "../src/lib/site.ts";
import { avatar, load, questTitles } from "../src/lib/wiki.ts";
import { lookupItem } from "../src/pages/shop/_items.ts";
import { buildSearchIndex } from "./wiki-search-index.mjs";

export function readCreatures() {
  const codex = new Map(load("codex").map(row => [row.id, row]));
  return load("creatures").map(animal => {
    const row = codex.get(animal.id);
    return {
      ...animal,
      creatureDisplayNumber: row?.creatureDisplayNumber,
      inHomepageCodex: inHomepageCodex(animal.id, "creatures"),
      codexFacts: row && creatureCodexFacts(row),
    };
  });
}

function cookingData() {
  const ingredients = load("recipe-ingredients");
  const materials = load("materials");
  const facts = loadCodexFacts();
  const recipes = load("cooking").map(recipe => ({
    ...recipe,
    category: cookingCategoryOrder[(codexSuiteId(recipe.productId) ?? 0) - 95200]
      ?? cookingCategoryOrder.find(category => recipe.dishTags.includes(category)),
    codexFacts: facts.get(recipe.productId),
    inHomepageCodex: inHomepageCodex(recipe.productId, "cooking"),
    ingredients: recipe.conds.map(cond => {
      const { slot, itemId, itemName, icon, qty } = cond;
      const choices = ingredients[cond.cond];
      const candidates = itemId ? [{ itemId, name: itemName, icon }] : Array.isArray(choices) ? choices : [];
      return {
        slot, qty,
        rule: [cond.tierLabel, cond.label || itemName].filter(Boolean).join(" · ") + ` ×${qty}`,
        fixed: Boolean(itemId),
        defaultId: recipe.exactConfig.assignmentBySlot?.[slot] ?? itemId,
        unverified: !candidates.length && ingredients._status[cond.cond] === "未核实",
        options: candidates.map(item => {
          const material = materials[item.itemId];
          return {
            ...item,
            source: material?.source || material?.sourceDesc || "来源待补录",
            candidate: material?.status === "候选",
          };
        }),
      };
    }),
  }));
  const otherFoods = load("other-food-stamina").map(({ id, name, points, dataRevision }) => ({
    id, name, points, dataRevision, icon: lookupItem(id)?.icon,
  }));
  return { recipes, otherFoods };
}

function neighborData() {
  const materials = load("materials");
  const furniture = load("furniture").items;
  const appearance = load("appearance").items;
  const creatures = load("creatures");
  const icons = new Map([...furniture, ...creatures]
    .filter(({ icon }) => icon).map(({ id, icon }) => [id, icon]));
  const links = new Map([
    ...furniture.map(({ id }) => [id, `/furniture/#item-${id}`]),
    ...appearance.map(({ id }) => [id, `/appearance/#item-${id}`]),
    ...creatures.map(({ id }) => [id, `/creatures/${id}/`]),
    ...load("cooking").map(({ id, productId }) => [productId, `/cooking/${id}/`]),
  ]);
  const linkedItem = item => links.get(item.id) ?? neighborGiftHref(item);
  return load("neighbors").map(neighbor => {
    const linkGift = gift => ({ ...gift, href: linkedItem(gift) });
    const name = neighbor.clientDetails?.profile?.find(entry => entry.model)
      ?.model.raw_row.localization?.["1"];
    return {
      ...neighbor,
      en: name?.zh === neighbor.name ? name.en : undefined,
      avatar: avatar(neighbor.npcId),
      prefs: { ...neighbor.prefs, like: neighbor.prefs.like.map(linkGift), dislike: neighbor.prefs.dislike.map(linkGift) },
      rewards: neighbor.rewards.map(reward => ({
        ...reward,
        icon: materials[reward.itemId]?.icon || icons.get(reward.itemId),
        href: linkedItem({ id: reward.itemId, name: reward.itemName }),
      })),
    };
  });
}

function gardeningData() {
  const { crops, flowers, gathering, wateringTiers, sourceTexts, ...garden } = load("gardening");
  const codexIds = homepageOtherIds();
  const facts = loadCodexFacts();
  const ranks = new Map(load("codex").filter(item => item.category === "materials" && !item.homepageExclusion)
    .map(({ id, materialQualityRank }) => [id, materialQualityRank]));
  return {
    ...garden,
    crops: crops.map(crop => ({
      ...crop,
      variants: crop.variants.map(variant => ({
        ...variant, inHomepageCodex: inHomepageCodex(variant.fruitId, "plants"),
      })),
    })),
    gathering: gathering.map(item => ({
      ...item, inCodex: codexIds.has(item.id), quality: itemQuality(ranks.get(item.id)), codexFacts: facts.get(item.id),
    })).sort((a, b) => Number(b.inCodex) - Number(a.inCodex) || a.id - b.id),
    flowers: flowerCards.map(flower => ({ ...flower, flowerInHomepageCodex: flowerInHomepageCodex(flower) })),
    flowerRecipes: flowerRouteGroups.map(({ species, recipes }) => ({
      species,
      recipes: recipes.map(({ parentA, parentB, result }) => ({
        parentA: parentA.plantId, parentB: parentB.plantId, result: result.plantId,
      })),
    })),
    watering: wateringTiers,
    sources: sourceTexts,
  };
}

function resolveTasks(ids) {
  return ids.flatMap(id => {
    const title = questTitles.get(id)?.trim();
    return title ? [{ id, title }] : [];
  });
}

function worldData(creatures) {
  const { season, ...world } = load("world");
  const byId = new Map(creatures.map(({ id, name, en }) => [id, { name, en }]));
  return {
    ...world,
    islands: world.islands.map(island => ({
      ...island,
      creatures: island.creatures.map(ref => ({ ...ref, ...byId.get(ref.creatureId) })),
    })),
    season: {
      ...season,
      chapters: season.chapters.map(({ tasks, ...chapter }) => ({
        ...chapter, questTitles: resolveTasks((tasks ?? []).map(({ id }) => id)),
      })),
    },
  };
}

function shopData() {
  const { groups, rows, conditions } = load("shop");
  const byId = new Map(rows.map(row => [row.rowId, row]));
  const byRow = new Map();
  for (const { rowId, counterType, goals, parameterRaw, conditionTree: tree } of conditions) {
    const taskIds = tree?.finishTaskCount?.taskIds ?? (tree?.taskStage ? [tree.taskStage.taskId] : []);
    const itemIds = tree?.bagItemChange?.filterList?.filterList.flatMap(filter => filter.byId?.itemIdList ?? []) ?? [];
    const entry = {
      counter: counterType, goals, goalIndex: Number(parameterRaw.split(",")[1]),
      threshold: tree?.thresh,
      tasks: taskIds.map(id => ({ id, title: questTitles.get(id)?.trim() || undefined })),
      items: itemIds.map(id => ({ id, name: lookupItem(id)?.name })),
      chefLevel: tree?.chefLevelGreaterOrEqual?.level,
      habitatId: tree?.habitatRestored?.habitatId,
      requiredTrackers: tree?.trackersSatisfiedCount?.trackerIdList.length,
    };
    if (!byRow.has(rowId)) byRow.set(rowId, []);
    byRow.get(rowId).push(entry);
  }
  return {
    shelves: Object.entries(shopShelfTabs).map(([id, title]) => ({ id: Number(id), title })),
    groups: groups.map(({ id, tabId, pages }) => ({
      id, shelfId: tabId, pages: pages.map(({ id, refresh }) => ({ id, daily: refresh === "STORE_PAGE_DAILY_REFRESH" })),
    })),
    products: shopProducts.map(product => ({
      ...product,
      offers: product.rowIds.map(rowId => {
        const { groupId, rawField10, pageRefreshEnum } = byId.get(rowId);
        return {
          rowId, groupId, price: rawField10, daily: pageRefreshEnum === "STORE_PAGE_DAILY_REFRESH",
          conditions: byRow.get(rowId) ?? [],
        };
      }),
    })),
  };
}

function catalogData(neighbors) {
  const facts = loadCodexFacts();
  const byNpc = new Map(neighbors.map(neighbor => [neighbor.npcId, neighbor]));
  const furniture = load("furniture");
  const appearance = load("appearance");
  return {
    furniture: {
      sets: furniture.sets,
      items: furniture.items.map(item => ({
        ...item,
        catalogCategory: furnitureCatalogCategory(item),
        questTitles: resolveTasks((item.questSources ?? []).map(({ taskId }) => taskId)),
        neighborSources: (item.neighborSources ?? []).flatMap(source => {
          const neighbor = byNpc.get(source.npcId);
          return neighbor ? [{
            ...source,
            name: neighbor.name,
            label: source.kind === "其他" ? source.sourceText : neighbor.name + source.kind,
            href: `/neighbors/${source.npcId}/`,
          }] : [];
        }),
        inHomepageCodex: inHomepageCodex(item.id, "furniture"),
        codexFacts: facts.get(item.id),
      })),
    },
    appearance: {
      sets: appearance.sets,
      items: appearance.items.map(item => ({
        ...item,
        catalogCategory: appearanceCatalogCategory(item),
        inHomepageCodex: inHomepageCodex(item.id, "appearance"),
        codexFacts: facts.get(item.id),
      })),
    },
  };
}

function homeData(events, catalogs, cooking) {
  const { version, revision, counts } = load("meta");
  const metrics = homepageMetrics().map(entry => entry.category === "materials" ? {
    ...entry, aliases: JSON.stringify(entry.ids.split(",").map(id => [id, "gathering", id])),
  } : entry);
  const byItem = new Map();
  for (const metric of metrics) {
    for (const id of metric.ids.split(",").filter(Boolean).map(Number)) byItem.set(id, [metric.key, id]);
    for (const [id, , catalogId] of JSON.parse(metric.aliases ?? "[]")) byItem.set(catalogId, [metric.key, id]);
  }
  for (const [kind, { items }] of Object.entries(catalogs)) {
    for (const { id } of items) byItem.set(id, [kind, id]);
  }
  for (const { id, productId } of cooking.recipes) byItem.set(productId, ["cooking", id]);
  const shopIds = shopProducts.map(({ itemId, shelfId }) => `${itemId}:${shelfId}`);
  const shopAliases = shopProducts.flatMap(({ itemId }, i) =>
    byItem.has(itemId) ? [[shopIds[i], ...byItem.get(itemId)]] : []);
  return {
    banner: {
      title: SITE_NAME,
      image: "assets/official/brand-wordmark-v3.png.webp",
      description: "《星布谷地》图鉴、友邻档案、活动与兑换码",
    },
    codexHubEntries: codexHubEntries().map(entry => entry.category === "shop"
      ? { ...entry, ids: shopIds.join(","), aliases: JSON.stringify(shopAliases) }
      : metrics.find(metric => metric.category === entry.category)),
    homepageMetrics: metrics,
    meta: { version, revision, counts },
    updatedAt: events.updatedAt,
    activities: events.activities,
    milestones: events.milestones,
    redeemGuide: events.redeemGuide,
    codes: events.codes.map(({ id, code, region, reward, startTime, endTime, validityType }) =>
      ({ id, code, region, reward, startTime, endTime, validityType })),
  };
}

export function buildVersionedModel() {
  const creatures = readCreatures();
  const cooking = cookingData();
  const neighbors = neighborData();
  const gardening = gardeningData();
  const achievements = load("achievements");
  const events = load("events");
  const world = worldData(creatures);
  const shop = shopData();
  const { furniture, appearance } = catalogData(neighbors);
  const searchIndex = buildSearchIndex({
    creatures, cooking, neighbors, gardening, achievements, events, world, shop: shop.products, furniture, appearance, avatar,
  });
  return { home: homeData(events, { furniture, appearance }, cooking), searchIndex, creatures, cooking, neighbors, gardening, achievements, events, world, shop, furniture, appearance };
}
