import { islandFacts } from '../src/lib/starsea-facts.ts';
import { COOKING_STAR_LEVELS } from "../src/lib/journal-backup.ts";
import { announcement } from "../src/lib/announcement.ts";
import { creatureCodexFacts } from "../apps/uni/src/shared/creatures.ts";
import { codexHasDaily, codexShopTitle, loadCodexFacts } from "../src/lib/codex.ts";
import { flowerInHomepageCodex, homepageMetrics, homepageOtherIds, inHomepageCodex } from "../src/lib/codex-homepage.ts";
import { appearanceCatalogCards, creatureCatalogItems, furnitureCatalogCards, furnitureCatalogCategory } from "../src/lib/catalog-order.ts";
import { appearancePropertyTags } from "../src/lib/appearance-properties.ts";
import { furniturePropertyTags } from "../src/lib/furniture-properties.ts";
import { itemQuality } from "../src/lib/catalog-quality.ts";
import { catalogSearchHref } from "../src/lib/catalog-search.ts";
import { cookingInfo, cookingRewardSource } from "../src/lib/cooking-info.ts";
import { codexSuiteId } from "../src/lib/codex-order.ts";
import { orderCookingRecipes } from "../src/lib/cooking-order.ts";
import { loadDecorationGuide } from "../src/lib/decoration.ts";
import { neighborEncounters } from "../src/lib/neighbor-encounters.ts";
import { gameNavigation } from "../src/lib/navigation.ts";
import { supplementalCatalogs, supplementalEntryId } from "../src/lib/supplemental-catalogs.ts";
import { consignmentCatalog, consignmentDataRevision } from "../src/lib/consignment.ts";
import { cookingPrices } from "../src/lib/cooking-prices.ts";
import { flowerCards, flowerRouteGroups } from "../src/lib/flower-catalog.ts";
import { neighborGiftHref } from "../src/lib/neighbor-gifts.ts";
import { shopProducts, shopShelfTabs } from "../src/lib/shop-catalog.ts";
import { SITE_NAME } from "../src/lib/site.ts";
import { avatar, load, questTitles } from "../src/lib/wiki.ts";
import { lookupItem } from "../src/pages/shop/_items.ts";
import { buildSearchIndex } from "./wiki-search-index.mjs";
import { candidateHref } from '../src/components/appraisal/candidate.ts';

// 与烹饪计算器和用途页保持一致，跳过不可选择的食材。
function hasUses(id) {
  return id !== 48004 && id !== 48005 && Object.hasOwn(load('field/uses').items, id);
}

export function readCreatures() {
  const { fishPrices } = load('field/economy');
  const codex = new Map(load("codex").map(row => [row.id, row]));
  return creatureCatalogItems().map(animal => {
    const row = codex.get(animal.id);
    return {
      ...animal,
      fishPrice: fishPrices[animal.id],
      hasUses: hasUses(animal.id),
      hasAppraisal: candidateHref(animal.id) === `/creatures/${animal.id}/` || undefined,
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
  const recipes = orderCookingRecipes(load("cooking")).entries.map(recipe => ({
    ...recipe,
    category: cookingInfo(recipe).facets.dishTags,
    source: cookingRewardSource(recipe),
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
  return { recipes, otherFoods, starLevels: COOKING_STAR_LEVELS, proficiencyBonuses: cookingPrices.proficiencyBonuses };
}

function neighborData() {
  const friends = new Map(load('field/friends').residents.map(row => [row.npcId, row]));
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
    ...load("cooking").map(({ id, productId }) => [productId, `/cooking/#recipe-${id}`]),
  ]);
  const linkedItem = item => links.get(item.id) ?? neighborGiftHref(item);
  const islands = new Map(load("world").islands.map(({ id, name }) => [id, name]));
  return load("neighbors").toSorted((a, b) => a.name.localeCompare(b.name, "zh-CN")).map(neighbor => {
    const encounter = neighborEncounters[neighbor.npcId];
    const friend = friends.get(neighbor.npcId);
    const extra = neighbor.prefs.like.length ? undefined : friend?.gifts;
    const linkGift = gift => ({ ...gift, href: linkedItem(gift) });
    const name = neighbor.clientDetails?.profile?.find(entry => entry.model)
      ?.model.raw_row.localization?.["1"];
    return {
      ...neighbor,
      encounterArea: encounter?.area ?? "其他",
      encounterIsland: encounter?.islandId && { id: encounter.islandId, name: islands.get(encounter.islandId) },
      en: name?.zh === neighbor.name ? name.en : undefined,
      avatar: avatar(neighbor.npcId),
      letterCount: friend?.letters.length,
      letters: friend?.letters ?? [],
      ...(extra?.length ? { giftSource: friend.giftSource, hasGiftPreference: true } : {}),
      prefs: { ...neighbor.prefs, like: (extra ?? neighbor.prefs.like).map(linkGift), dislike: neighbor.prefs.dislike.map(linkGift) },
      rewards: neighbor.rewards.map(reward => ({
        ...reward,
        icon: materials[reward.itemId]?.icon || icons.get(reward.itemId),
        href: linkedItem({ id: reward.itemId, name: reward.itemName }),
      })),
    };
  });
}

function gardeningData() {
  const useFlag = id => hasUses(id) || undefined;
  const { crops, flowers, gathering, wateringTiers, sourceTexts, ...garden } = load("gardening");
  const codexIds = homepageOtherIds();
  const facts = loadCodexFacts();
  const materials = load("materials");
  const ranks = new Map(load("codex").filter(item => item.category === "materials" && !item.homepageExclusion)
    .map(({ id, materialQualityRank }) => [id, materialQualityRank]));
  return {
    ...garden,
    crops: crops.map(crop => ({
      ...crop,
      variants: crop.variants.map(variant => ({
        ...variant, hasUses: useFlag(variant.fruitId), inHomepageCodex: inHomepageCodex(variant.fruitId, "plants"), suiteId: codexSuiteId(variant.fruitId),
      })),
    })),
    gathering: gathering.map(item => ({
      ...item, hasUses: useFlag(item.id), inCodex: codexIds.has(item.id), quality: itemQuality(["野草", "野果与蘑菇"].includes(item.category) ? 0 : ranks.get(item.id)), codexFacts: facts.get(item.id),
    })).sort((a, b) => Number(b.inCodex) - Number(a.inCodex) || a.id - b.id),
    flowers: flowerCards.map(flower => ({ ...flower, hasUses: useFlag(flower.materialId), flowerInHomepageCodex: flowerInHomepageCodex(flower),
      suiteId: codexSuiteId(flower.materialId), materialIcon: materials[flower.materialId]?.icon })),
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

// 章节中的相关友邻入口，不能由此推断奖励领取条件。
const souvenirRefs = new Map([[100102, [1000040, 12]], [100201, [1000041, 1019]], [100202, [1000056, 1008]]]);
function chapterSouvenir(id, tasks, routes) {
  const ref = souvenirRefs.get(id);
  if (!ref) return;
  const matches = routes.filter(route => tasks.some(task => task.title.includes(route.name)));
  const route = matches[0];
  if (matches.length !== 1 || route.npcId !== ref[1] ||
      !tasks.some(task => task.id === ref[0] && task.title.includes(route.name))) return;
  return { npcId: route.npcId, name: route.name, totalCost: route.totalCost, levelCount: route.levels.length };
}

function worldData(creatures) {
  const { season, ...world } = load("world");
  const souvenirs = load('field/souvenirs');
  // 奇季源没有数字季 ID，严格校验同修订和同季，保留纪念礼原路线的 npcId。
  const sameSeason = souvenirs.dataRevision === load('meta').dataVersion?.game?.dataRevision && souvenirs.season === season.name;
  const byId = new Map(creatures.map(({ id, name, en, icon }) => [id, { name, en, icon }]));
  return {
    ...world,
    islands: world.islands.map(island => ({
      ...island,
      creatures: island.creatures.map(ref => ({ ...ref, ...byId.get(ref.creatureId) })),
    })),
    season: {
      ...season,
      souvenirs: sameSeason ? { season: souvenirs.season, currency: { name: souvenirs.currency.name }, totalCost: souvenirs.totalCost } : undefined,
      chapters: season.chapters.map(({ tasks, ...chapter }) => {
        const questTitles = resolveTasks((tasks ?? []).map(({ id }) => id));
        return { ...chapter, questTitles, souvenir: sameSeason ? chapterSouvenir(chapter.id, questTitles, souvenirs.routes) : undefined };
      }),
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
  function cardSources(item, tasks = [], rewards = []) {
    const fact = facts.get(item.id);
    const shopTitle = fact && fact.shopTabs.length ? codexShopTitle(fact) : undefined;
    const source = item.source && !rewards.some(row => row.sourceText === item.source) ? item.source : undefined;
    return {
      shopTitle,
      daily: Boolean(fact && codexHasDaily(fact)),
      acquire: [...new Set([source, ...tasks.map(row => `任务 · ${row.title}`), ...rewards.map(row => row.label),
        shopTitle && "格连商店购买"].filter(Boolean))],
      acquirePending: item.status === "未核实" || (!item.source && !tasks.length && !rewards.length),
    };
  }
  return {
    furniture: {
      sets: furniture.sets,
      items: furnitureCatalogCards().map(({ item, category, filterValues, inCodex }, catalogRank) => {
        const questTitles = resolveTasks((item.questSources ?? []).map(({ taskId }) => taskId));
        const neighborSources = (item.neighborSources ?? []).flatMap(source => {
          const neighbor = byNpc.get(source.npcId);
          return neighbor ? [{
            ...source,
            name: neighbor.name,
            label: source.kind === "其他" ? source.sourceText : neighbor.name + source.kind,
            href: `/neighbors/${source.npcId}/`,
          }] : [];
        });
        return { ...item, catalogRank, catalogCategory: category, filterValues, questTitles, neighborSources,
          propertyTags: furniturePropertyTags(item), ...cardSources(item, questTitles, neighborSources),
          inHomepageCodex: inCodex, codexFacts: facts.get(item.id) };
      }),
    },
    appearance: {
      sets: appearance.sets,
      items: appearanceCatalogCards().map(({ item, category, inCodex }, catalogRank) => ({
        ...item,
        catalogRank,
        catalogCategory: category,
        propertyTags: appearancePropertyTags(item),
        ...cardSources(item),
        inHomepageCodex: inCodex,
        codexFacts: facts.get(item.id),
      })),
    },
  };
}

function homeData(events, neighbors) {
  const { version, revision, counts } = load("meta");
  const metrics = homepageMetrics().map(entry => entry.category === "materials" ? {
    ...entry, aliases: JSON.stringify(entry.ids.split(",").map(id => [id, "gathering", id])),
  } : entry);
  return {
    banner: {
      title: SITE_NAME,
      image: "assets/official/brand-wordmark-v3.png.webp",
      description: "《星布谷地》图鉴、友邻档案、活动日程",
    },
    codexHubEntries: metrics,
    homepageMetrics: metrics,
    meta: { version, revision, counts },
    updatedAt: events.updatedAt,
    navigation: gameNavigation,
    announcement,
    birthdays: neighbors.flatMap(({ birthday, name, npcId, avatar }) => birthday ? [{ name, npcId, avatar, month: birthday.month, day: birthday.day }] : []),
    activities: events.activities,
    milestones: events.milestones,
  };
}

function supplementalData() {
  const bazaar = load("bazaar-shop").toSorted((a, b) => a.id - b.id);
  const bazaarActions = new Set(bazaar.filter(({ action }) => action).map(({ id }) => id));
  const icons = new Map(load("design-card-icons").map(({ id, icon }) => [id, icon]));
  const cards = new Map();
  for (const item of load("furniture").items) {
    if (item.cardId == null || !item.cardName || cards.has(item.cardId)) continue;
    cards.set(item.cardId, {
      id: item.cardId, name: item.cardName, icon: icons.get(item.cardId), source: item.cardSource,
      anchor: "design-card-" + item.cardId, category: furnitureCatalogCategory(item),
      relatedHref: catalogSearchHref("/furniture/", String(item.id)), relatedLabel: "制作 " + item.name,
    });
  }
  return {
    ...Object.fromEntries(supplementalCatalogs.map(({ kind }) => [kind,
      load(kind).map(({ planting, ...item }) => ({
        ...item,
        anchor: supplementalEntryId(item.id),
        planting: kind === "ground-designs" && item.category === "路面" ? planting : undefined,
      })),
    ])),
    actions: load("actions").map(item => ({
      ...item, anchor: "action-" + item.id,
      sources: [
        ...(bazaarActions.has(item.id) ? [{ text: "街市商店兑换", href: "/bazaar-shop/#bazaar-" + item.id }] : []),
        ...item.sources ?? [],
      ],
    })),
    "design-cards": [...cards.values()].sort((a, b) => a.id - b.id),
    "bazaar-shop": bazaar.map(item => ({
      ...item, anchor: "bazaar-" + item.id, quality: itemQuality(item.rank), currency: "街乐果冻",
      relatedHref: item.action ? "/actions/#action-" + item.id : undefined, relatedLabel: "动作图鉴",
    })),
    "loomix-shopping": load("tv-shopping").map(item => ({
      ...item, anchor: item.anchors[0], quality: itemQuality(item.rank), currency: "足迹",
    })),
  };
}

function starseaData({ maps: mapData, islandTypes = {} }, creatures, gardening, cards) {
  const { landing, islands: reviewed } = load('field/islets');
  const islets = new Map(reviewed.map(row => [row.id, row]));
  const matches = (a, b) => a.id === b.id && a.name === b.name;
  // 星海旅行内置在主包。只投影已核对的收藏类型和必要的植株编号，不复制图鉴或从跳转目标反推标记。
  function project(item, group, guide) {
    if (group === 'abundanceChest') {
      const card = cards.find(row => matches(row, item));
      if (card) return { ...item, icon: card.icon, markKind: 'design-cards' };
      const seed = gardening.chains.find(row => row.seedId === item.id && row.seedName === item.name);
      return seed?.icon ? { ...item, icon: seed.icon } : item;
    }
    if (group === 'creatures') {
      return guide.creatures.some(row => matches(row, item)) && creatures.some(row => matches(row, item))
        ? { ...item, markKind: 'creatures' } : item;
    }
    if (!guide.resources.some(row => matches(row, item))) return { ...item, referenceOnly: true };
    if (group === 'flowers') {
      const flower = gardening.flowers.find(row => row.materialId === item.id && row.materialName === item.name);
      return flower ? { ...item, markKind: 'flowers', plantId: flower.plantId } : item;
    }
    if (group === 'plants') {
      const fruit = variants.find(row => row.fruitId === item.id && row.fruitName === item.name);
      if (fruit) return { ...item, markKind: 'crop-variants', plantId: fruit.plantId };
    }
    const gathering = gardening.gathering.find(row => matches(row, item));
    return gathering ? { ...item, markKind: gathering.inCodex ? 'codex' : 'gathering' } : item;
  }
  const variants = gardening.crops.flatMap(crop => crop.variants);
  const resources = new Map(load('starsea-travel').map(island => {
    const guide = islets.get(island.id);
    if (!guide) return [island.id, island];
    const row = { ...island };
    for (const key of ['creatures', 'flowers', 'plants', 'other', 'abundanceChest']) {
      if (row[key]) row[key] = row[key].map(item => project(item, key, guide));
    }
    return [island.id, row];
  }));
  const zones = new Map();
  const mapped = new Set();
  for (const { name, background, islands, encounters = [] } of mapData) {
    for (const { id, x, y, icon } of islands) {
      zones.set(id, name);
      if (background && icon && x !== null && y !== null) mapped.add(id);
    }
    for (const { islandId } of encounters) zones.set(islandId, name);
  }
  const islands = load("world").islands.map(({ id, name, nameEn, region, themeRaw }) => ({
    id, name, nameEn, region: region === "NPC" ? "友邻相关" : region, themeRaw,
    zone: zones.get(id), islandType: islandTypes[id], mapped: mapped.has(id), resources: resources.get(id),
    islet: islets.has(id) ? { weights: islets.get(id).weights } : undefined,
  }));
  const names = new Map(islands.map(({ id, name }) => [id, name]));
  const neighbors = new Map(load("neighbors").map(({ npcId, name }) => [npcId, name]));
  const maps = mapData.flatMap(({ id, name, background, islands, encounters = [] }) => {
    if (!background) return [];
    const points = islands.flatMap(({ id, x, y, icon, unlockVisits }) => {
      const name = names.get(id);
      return name && icon && x !== null && y !== null ? [{ id, name, x, y, icon, unlockVisits }] : [];
    });
    if (!points.length) return [];
    return [{
      id, name, background, points,
      encounters: encounters.flatMap(({ neighborId, islandId, note }) => neighbors.has(neighborId) && names.has(islandId)
        ? [{ neighborId, neighbor: neighbors.get(neighborId), island: names.get(islandId), note }] : []),
    }];
  });
  const seeds = islands.flatMap(({ id, name, resources }) =>
    [["plants", "岛屿资源"], ["abundanceChest", "丰饶宝箱"]].flatMap(([key, source]) =>
      (resources?.[key] ?? []).filter(item => item.name.endsWith("种子")).map(item =>
        ({ ...item, islandId: id, island: name, source }))));
  return { islands, maps, seeds, landing };
}

function cultivationData(gardening) {
  const flowers = new Map(gardening.flowers.map(flower => [flower.plantId, flower]));
  return gardening.flowerRecipes.toSorted((a, b) => Number(b.species === "百子莲") - Number(a.species === "百子莲"))
    .map(({ species, recipes }) => {
      const byResult = new Map(recipes.map(row => [row.result, row]));
      const parents = new Set(recipes.flatMap(({ parentA, parentB }) => [parentA, parentB]));
      const routes = recipes.filter(({ result }) => !parents.has(result)).map(({ result }) => {
        const steps = new Map();
        function visit(id) {
          const step = byResult.get(id);
          if (!step || steps.has(id)) return;
          steps.set(id, step);
          visit(step.parentA);
          visit(step.parentB);
        }
        visit(result);
        return { goal: flowers.get(result), steps: [...steps.values()].reverse().map(step =>
          [step.parentA, step.parentB, step.result].map(id => flowers.get(id))) };
      });
      return { species, routes };
    });
}

export function buildVersionedModel(starseaMap) {
  const creatures = readCreatures();
  const cooking = cookingData();
  const neighbors = neighborData();
  const gardening = gardeningData();
  const achievements = load("achievements");
  const events = load("events");
  const world = worldData(creatures);
  const shop = shopData();
  const { furniture, appearance } = catalogData(neighbors);
  const supplemental = supplementalData();
  const starseaTravel = starseaData(starseaMap, creatures, gardening, supplemental['design-cards']);
  starseaTravel.islands.forEach(islandFacts({ creatures, gardening, consignmentCatalog: { items: consignmentCatalog } }));
  const searchIndex = buildSearchIndex({
    supplemental, starseaTravel,
    creatures, cooking, neighbors, gardening, achievements, events, world, shop: shop.products, furniture, appearance, avatar,
  });
  return {
    home: homeData(events, neighbors),
    searchIndex, creatures, cooking, neighbors, gardening, achievements, events, world, shop, furniture, appearance,
    ...supplemental, starseaTravel, cultivation: cultivationData(gardening),
    consignmentCatalog: { dataRevision: consignmentDataRevision, items: consignmentCatalog },
    cookingValue: cookingPrices, decoration: loadDecorationGuide(),
  };
}
