const index = (rows = [], key = 'id') => new Map(rows.map(row => [row[key], row]));
const by = (rows, key) => {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row[key])) groups.set(row[key], []);
    groups.get(row[key]).push(row);
  }
  return groups;
};

// Retain the site's display order without using positions to join records.
function ordered(rows, baseline = []) {
  const rank = new Map(baseline.map((row, i) => [row.id, i]));
  return [...rows].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
}

const colors = { white: '白色', blue: '蓝色', purple: '紫色', gold: '金色', green: '绿色', red: '红色', yellow: '黄色' };
const types = { NORMAL: '常规菜谱', SECRET: '隐藏/秘制', INNATE: '初始自带' };
const quantityText = rows => rows.map(x => `${x.name} ×${x.qty}`).join('；');

function research(entry) {
  return {
    objectives: (entry.researchObjectives ?? []).map(x => x.zh).filter(Boolean),
    milestones: (entry.researchMilestones ?? []).map(x => x.zh).filter(Boolean),
    researchPools: (entry.researchRewardPools ?? []).map(pool => {
      const items = (pool.items ?? []).map(x => `${x.name ?? x.itemId} ×${x.quantity}`).join('、');
      return `索引 ${pool.index} · 奖励池 ${pool.poolId}` + (items ? `（${items}）` : '');
    }),
  };
}

export function life({ data, base, image, entity, revision, official, schemaVersion }) {
  const rows = key => data[`${key}.json`] ?? [];
  const icon = id => id ? image(id) : '';
  const entries = index(rows('collection/entries').map(entity));
  const suite = entry => entries.get(entry?.suiteEntryId);
  const facts = (entry, record, extra = []) => entry && ({
    id: entry.id, sources: entry.acquisition ?? [], ...research(entry), points: record?.points,
    itemRewardPools: [], shop: [], road: [], extra, shopTabs: [], dailyShopPages: [], dailyShopProducts: [],
    suite: suite(entry) && { id: entry.suiteEntryId, name: suite(entry).name },
  });
  // Recipe/plant IDs identify the entity, while a collection entry refers to its output.
  function membership(category, id, outputId = id) {
    const record = official(category, id);
    return record?.entryId == null || record.entryId === outputId ? record : undefined;
  }
  const species = rows('creatures/species');
  const values = index(rows('economy/item-values'), 'itemId');
  const previous = index(base.creatures);
  const creatures = ordered(species, base.creatures).map(x => {
    const old = previous.get(x.id);
    const record = membership('creatures', x.id);
    const entry = entries.get(record?.entryId ?? x.id);
    const number = entry?.creatureDisplayNumber;
    const totals = record?.points;
    const same = old?.name === x.name;
    const description = entry?.introduction ?? '';
    return {
      id: x.id, name: x.name, en: x.en ?? '', cat: x.category, icon: icon(x.image), iconBig: icon(x.largeImage),
      desc: x.description ?? '', region: x.region ?? '', habitat: x.habitat ?? '', time: x.time ?? '', weather: x.weather ?? '',
      season: x.season ?? '', method: x.method ?? '', source: x.method ?? '', gallery: icon(x.galleryImage),
      exhibitionText: x.exhibitionText, exhibitionSource: x.exhibitionText ? 'slot189' : description ? 'codexDescription' : undefined,
      fishPrice: ['河鱼', '海鱼'].includes(x.category) ? values.get(x.id)?.valueField14 : undefined,
      hasUses: old?.hasUses, hasAppraisal: old?.hasAppraisal, inHomepageCodex: Boolean(record),
      creatureDisplayNumber: number != null ? { number, dataRevision: revision } : undefined,
      codexSizeRange: x.minCm != null && x.maxCm != null ? { minCm: x.minCm, maxCm: x.maxCm, dataRevision: revision } : undefined,
      codexHabitat: x.codexHabitat ? { zh: x.codexHabitat, configCandidate: Boolean(old?.codexHabitat?.zh === x.codexHabitat && old.codexHabitat.configCandidate), dataRevision: revision } : undefined,
      codexStarScores: Array.isArray(totals) ? { totals, dataRevision: revision,
        rank: old?.codexStarScores?.totals?.join() === totals.join() ? old.codexStarScores.rank : undefined } : undefined,
      codex: { description: { zh: description }, scientific_name_text: same ? old.codex?.scientific_name_text : undefined, itemDescription: '' },
      codexFacts: entry && { ...research(entry), specs: [
        ...(number == null ? [] : [['配置展示编号', String(number).padStart(3, '0')]]),
        ...(x.method ? [['获取方式', x.method]] : []), ...(suite(entry) ? [['所属套组', suite(entry).name]] : []),
      ] },
    };
  });

  const items = new Map();
  function register(list, href) {
    for (const x of list) items.set(x.id, { ...x, href: href?.(x) });
  }
  register(rows('items/currencies'));
  register(rows('plants/gathering'));
  register(rows('items/materials'));
  register(rows('items/furniture'), x => `/furniture/#item-${x.id}`);
  register(rows('items/appearance'), x => `/appearance/#item-${x.id}`);
  register(species, x => `/creatures/${x.id}/`);
  register(rows('cooking/recipes').map(x => ({ ...x, id: x.productId, recipeId: x.id })), x => `/cooking/#recipe-${x.recipeId}`);
  const item = id => items.get(id) ?? entries.get(id) ?? {};
  const prices = data['cooking/prices.json'] ?? {};
  const proficiencyBonuses = prices.proficiencyBonuses ?? [];
  const ingredientBuyback = Object.fromEntries((prices.ingredients ?? []).map(x => [x.itemId, x.price]));
  const ingredientPrices = { ...ingredientBuyback };
  // 售价按收购价估算。仅能购买的食材另取商店最低有效售价作为成本。
  const shopOnly = new Set(rows('items/materials').filter(x => x.obtain === '格连商店购买').map(x => x.id));
  for (const id of shopOnly) delete ingredientPrices[id];
  const offers = index(data['economy/shop-details.json']?.offers ?? []);
  for (const { id, itemId } of data['economy/shops.json']?.offers ?? []) {
    if (!shopOnly.has(itemId)) continue;
    const price = offers.get(id)?.rawField10;
    if (price > 0 && price < (ingredientPrices[itemId] ?? Infinity)) ingredientPrices[itemId] = price;
  }
  const cookingValue = {
    dataRevision: revision, source: base.cookingValue?.source, proficiencyBonuses,
    ingredientBuyback, ingredientPrices,
  };
  const cooking = {
    recipes: makeRecipes(rows, base.cooking?.recipes ?? [], item, icon, revision, membership, entries, suite, facts, schemaVersion),
    otherFoods: rows('cooking/stamina').map(x => ({ ...x, dataRevision: revision, icon: icon(item(x.id).image) })),
    starLevels: base.cooking?.starLevels ?? [1, 2, 3, 4], proficiencyBonuses,
  };
  const neighbors = makeNeighbors(rows, base.neighbors ?? [], item, icon);
  const gardening = makeGarden(rows, base.gardening ?? {}, item, icon, revision, membership, entries, facts);
  return { creatures, cooking, cookingValue, neighbors, gardening, cultivation: routes(gardening) };
}

function makeRecipes(rows, baseline, item, icon, revision, membership, entries, suite, facts, schemaVersion) {
  const recipes = rows('cooking/recipes');
  const ids = new Set(recipes.map(r => r.id));
  const choices = index(rows('cooking/ingredients'), 'condition');
  const previous = index(baseline);
  const options = index(baseline.flatMap(x => (x.ingredients ?? []).flatMap(y => y.options ?? [])), 'itemId');
  function option(itemId, label) {
    const x = item(itemId);
    return { itemId, name: x.name ?? label ?? String(itemId), icon: icon(x.image),
      source: x.obtain || x.method || '来源待补录', candidate: Boolean(options.get(itemId)?.candidate) };
  }
  return ordered(recipes, baseline).map(x => {
    if (x.advanceRecipeId != null && (x.advanceRecipeId === x.id || !ids.has(x.advanceRecipeId))) {
      throw Error(`菜谱进阶引用无效 ${x.id} → ${x.advanceRecipeId}`);
    }
    const old = previous.get(x.id);
    const record = membership('cooking', x.id, x.productId);
    const entry = entries.get(x.productId);
    const assignmentBySlot = Object.fromEntries((x.defaultSlots ?? []).map(y => [y.slot, y.itemId]));
    const conds = (x.ingredients ?? []).map(y => ({
      slot: y.slot, cond: y.condition ?? '', label: y.label ?? '', tier: y.tier ?? '', tierLabel: colors[y.tier] ?? '',
      itemId: y.itemId ?? null, itemName: y.itemId ? item(y.itemId).name ?? y.label ?? String(y.itemId) : '', qty: y.quantity, icon: icon(item(y.itemId).image),
    }));
    const ingredients = conds.map(y => {
      const candidates = y.itemId ? [option(y.itemId, y.label)] : (choices.get(y.cond)?.itemIds ?? []).map(id => option(id));
      return { slot: y.slot, qty: y.qty, rule: [y.tierLabel, y.label || y.itemName].filter(Boolean).join(' · ') + ` ×${y.qty}`,
        fixed: Boolean(y.itemId), defaultId: assignmentBySlot[y.slot] ?? y.itemId, unverified: !candidates.length, options: candidates };
    });
    const summary = quantityText(conds.map(y => {
      const name = y.label || y.itemName;
      return { name: name.startsWith(y.tierLabel) ? name : y.tierLabel + name, qty: y.qty };
    }));
    const exact = (x.exactIngredients ?? []).map(({ itemId, quantity }) => ({
      itemId, qty: quantity, name: item(itemId).name ?? String(itemId), icon: icon(item(itemId).image),
    }));
    const notes = new Map((old?.rewardGroups ?? []).map(y => [String(y['奖励组编号']), y['配置备注原文']]));
    const rewardGroups = (x.rewardGroups ?? []).map(y => ({
      '物品ID': String(x.id), '物品名': x.itemName, '奖励组编号': String(y.groupId), '数量字段4': String(y.quantity),
      '配置备注原文': notes.get(String(y.groupId)) ?? '',
    }));
    const sources = [...new Set(rewardGroups.map(y => y['配置备注原文'].replace(/_\d+$/, '').trim()))].filter(s => s && !['菜谱', '食谱'].includes(s));
    const effects = (x.effects ?? []).map(({ description, ...effect }) => ({ ...effect, desc: description ?? '' }));
    const extra = [
      ['菜谱食材候选（Wiki 索引）', ingredients.map(y => `槽 ${y.slot} · ${y.options.length} 种候选`).join('；')],
      ['菜谱食材标签槽（配置）', ingredients.map(y => `槽 ${y.slot} · ${y.rule}`).join('；')],
      ['菜谱指定食材（配置清单）', quantityText(exact).replaceAll('；', '、')], ['厨具', x.appliance],
      ['基础恢复力气', x.stamina?.toString()], ['菜谱效果（配置）', effects.map(y => `${y.name}（${y.buffId}）`).join('、')],
      ['获取方式（配置）', entry?.acquisition?.join('；')], ['配置收藏积分', record?.points?.toString()],
    ].filter(([, text]) => text);
    const sum = list => list.reduce((n, y) => n + y.qty, 0);
    return {
      id: x.id, productId: x.productId, name: x.name, en: x.en ?? '', recipeItem: x.itemName ?? '', type: x.type,
      advanceRecipeId: x.advanceRecipeId ?? (['1.3.0', '1.4.0'].includes(schemaVersion) ? null : undefined),
      typeCn: types[x.type] ?? x.type, appliance: x.appliance ?? '', obtain: x.obtain ?? '', desc: x.description ?? '',
      icon: icon(x.image), iconBig: icon(x.largeImage), shareRecipeId: x.shareRecipe?.id ?? null, shareRecipe: x.shareRecipe,
      summary, exactText: quantityText(exact), conds, exact, ingredients,
      rawSourceHint: exact.map(y => `${y.name}：${item(y.itemId).obtain || '来源待补录'}`).join(' / '),
      exactConfig: { assignmentBySlot, slotQuantitySum: sum(conds), listQuantitySum: sum(exact), missingFixedQuantity: {} },
      rewardGroups, rewardGroupsText: rewardGroups.map(y => `组${y['奖励组编号']}` + (y['配置备注原文'] ? `（${y['配置备注原文']}）` : '')).join('；'),
      source: sources.length ? `奖励来源：${sources.join('、')}` : x.obtain ?? '', dishTags: x.tags ?? [],
      dishTagsMeatVeg: old?.productId === x.productId && old?.summary === summary ? old.dishTagsMeatVeg : [],
      regionFlavor: x.regionFlavor ?? '', isMiracle: Boolean(x.isMiracle), taste: x.taste ?? '', clientTier: x.tier,
      clientTierCn: ['', '简单', '招牌', '宴客', '秘制'][x.tier] ?? '', effects, nameVariants: [],
      baseStamina: x.stamina != null ? { points: x.stamina, dataRevision: revision } : undefined, productQualityRank: x.qualityRank,
      category: suite(entry)?.name ?? x.tags?.find(tag => tag !== '神秘菜肴'), codexFacts: facts(entry, record, extra), inHomepageCodex: Boolean(record),
    };
  });
}

function makeNeighbors(rows, baseline, item, icon) {
  const previous = index(baseline, 'npcId');
  const lettersByNpc = by(rows('characters/letters'), 'npcId');
  const islands = index(rows('world/islands'));
  const recipeItems = index(rows('cooking/recipes'));
  return rows('characters/neighbors').map(x => {
    const old = previous.get(x.id);
    const island = islands.get(old?.encounterIsland?.id);
    const requests = index(x.requestDetails);
    const gifts = index([...(old?.prefs?.like ?? []), ...(old?.prefs?.dislike ?? [])]);
    function gift(id) {
      const info = item(id);
      const name = info.name ?? gifts.get(id)?.name ?? String(id);
      return { id, name, icon: icon(info.image), href: info.href ?? (gifts.get(id)?.name === name ? gifts.get(id).href : undefined) };
    }
    const like = (x.preferences?.like ?? []).map(gift);
    const dislike = (x.preferences?.dislike ?? []).map(gift);
    const letters = (lettersByNpc.get(x.id) ?? []).map(({ id, title, body }) => ({ id, title, body }));
    return {
      npcId: x.id, name: x.name, en: x.en ?? (old?.name === x.name ? old.en : undefined), avatar: icon(x.avatarImage),
      encounterArea: old?.encounterArea ?? '其他', encounterIsland: island && { id: island.id, name: island.name },
      quotes: x.quotes ?? [], birthday: x.birthday, stories: x.stories ?? [], storyImages: (x.storyImages ?? []).map(icon),
      letterCount: letters.length, letters, prefs: { like, dislike }, hasGiftPreference: Boolean(like.length || dislike.length),
      affinity: (x.affinityDetails ?? x.affinity ?? []).map(y => ({ tier: y.tier, title: y.title ?? '', cond: y.condition ?? '',
        hint: y.hint ?? '', done: y.completion ?? '' })),
      decorImage: icon(x.decorImage), decor: (x.requests ?? []).map(y => {
        const details = requests.get(y.id);
        return { id: y.id, title: y.title, diff: y.difficulty, request: y.request, hint: details?.hint ?? '',
          reqs: (details?.requirements ?? []).map(({ text }) => ({ text })) };
      }),
      specialAbilities: (x.abilities ?? []).map(text => ({ text })), foodCropComments: (x.foodCropComments ?? []).map(text => ({ text })),
      rewards: (x.rewards ?? []).map(({ itemId, kind }) => {
        const info = item(itemId);
        const before = old?.rewards?.find(y => y.itemId === itemId && y.kind === kind);
        const itemName = recipeItems.get(itemId)?.itemName ?? info.name ?? before?.itemName ?? String(itemId);
        return { itemId, kind, itemName, icon: icon(info.image), href: info.href,
          sourceText: before && old.name === x.name ? before.sourceText : `${x.name}${kind}获得` };
      }),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}

const speciesNames = '大花马齿苋 百子莲 百日菊 矮牵牛 冰凌花 帝王花 风铃草 美人蕉 小丽花 朱顶红 向日葵 紫罗兰 月季 百合 雏菊'.split(' ');

function makeGarden(rows, old, item, icon, revision, membership, entries, facts) {
  const config = rows('plants/cultivation');
  const variants = by(rows('plants/variants'), 'seedId');
  const previous = index((old.crops ?? []).flatMap(x => x.variants ?? []), 'fruitId');
  const conditionRows = (config.gradeConditions ?? []).map(x => {
    const scores = Object.fromEntries((x.scores ?? []).map(y => [y.index, y.value]));
    return { id: x.id, fields: { 0: x.id, ...scores }, enums: { 1: x.criterion, 2: x.policy, 3: x.operator, 4: x.operand }, scores };
  });
  const tiers = list => (list ?? []).map(x => ({ tier: x.tier ?? null, values: x.values }));
  const crops = rows('plants/crops').map(x => {
    const fruits = (variants.get(x.id) ?? []).map(y => ({
      plantId: y.id, plantName: y.name, fruitId: y.fruitId, fruitName: y.fruitName, form: y.form, formCode: y.formCode,
      formEnum: y.formEnum, rank: y.rank, rankCode: y.rankCode, rankEnum: y.rankEnum, mutation: y.mutation ?? '', icon: icon(y.image),
      hasUses: previous.get(y.fruitId)?.hasUses, inHomepageCodex: Boolean(membership('crop-variants', y.id, y.fruitId)), suiteId: entries.get(y.fruitId)?.suiteEntryId,
    }));
    return {
      seedId: x.id, seedName: x.name, en: x.en ?? '', days: x.days, sprout: x.sprout ?? '', source: x.obtain ?? '',
      icon: icon(x.image), iconBig: icon(x.largeImage), variants: fruits, variantCount: fruits.length, stageIds: x.stageIds ?? [],
      cycleEnum: x.cycleEnum, yieldTiers: tiers(x.yieldTiers), qualityTiers: tiers(x.qualityTiers),
      pestTiers: (x.pestTiers ?? []).map(values => ({ values })), conditionRows, unnamedRows: [],
      codexGrowth: { maturityDays: x.maturityDays, harvestRounds: x.harvestRounds, dataRevision: revision },
    };
  });
  const oldFlowers = index(old.flowers, 'materialId');
  const flowers = rows('plants/flowers').map(x => {
    const bare = x.name.replace(/株$/, '');
    const species = speciesNames.find(name => bare.endsWith(name)) ?? bare;
    const code = ['white', 'blue', 'purple', 'gold'][x.qualityRank];
    const material = item(x.materialId);
    return {
      plantId: x.id, plantName: x.name, materialId: x.materialId, materialName: x.materialName, budId: x.budId ?? null,
      budName: x.budName ?? '', source: x.obtain ?? '', icon: icon(x.image), materialIcon: icon(material.image),
      materialSources: material.obtain ? [{ '物品ID': String(x.materialId), '物品名': x.materialName, '来源原文': material.obtain }] : [],
      harvestNote: x.harvestText, taskNote: x.taskText, hybridTag: x.hybridTag, flowerQualityRank: x.qualityRank,
      color: bare === '紫罗兰' ? '紫' : bare.slice(0, bare.length - species.length), species, quality: code && { code, label: colors[code] },
      hasUses: oldFlowers.get(x.materialId)?.hasUses, flowerInHomepageCodex: Boolean(membership('flowers', x.id, x.materialId)),
      suiteId: entries.get(x.materialId)?.suiteEntryId,
    };
  }).sort((a, b) => a.plantId - b.plantId);
  const materials = index(flowers, 'materialId');
  const chains = rows('plants/chains').map(x => ({
    seedId: x.id, seedName: x.name, stages: x.stages, chain: x.stages.map(y => y.name).join(' → '), icon: icon(x.image),
    initialEffect: x.initialEffect, flowerMaterialId: x.flowerMaterialId ?? null, flower: materials.get(x.flowerMaterialId)?.materialName ?? '',
  }));
  const gathered = index(old.gathering);
  const gathering = rows('plants/gathering').map(x => {
    const record = membership('materials', x.id) ?? membership('plants', x.id);
    const entry = entries.get(record?.entryId ?? x.id);
    const extra = [['分类', x.category], ['来源', x.obtain], ['获取方式（配置）', entry?.acquisition?.join('；')]].filter(([, text]) => text);
    return { id: x.id, name: x.name, en: x.en ?? '', tag: x.tag ?? '', source: x.obtain ?? '', desc: x.description ?? '',
      icon: icon(x.image), iconBig: icon(x.largeImage), category: x.category, hasUses: gathered.get(x.id)?.hasUses,
      inCodex: Boolean(record), quality: ['野草', '野果与蘑菇'].includes(x.category) ? { tier: 'white', label: '白色' } : gathered.get(x.id)?.quality,
      codexFacts: facts(entry, record, extra) };
  }).sort((a, b) => Number(b.inCodex) - Number(a.inCodex) || a.id - b.id);
  // Parent pairs are curated by the site. Resolve them only against current official plants.
  const visible = index(flowers.filter(x => x.flowerInHomepageCodex), 'plantId');
  const flowerRecipes = (old.flowerRecipes ?? []).map(({ species, recipes }) => ({ species,
    recipes: recipes.filter(r => [r.parentA, r.parentB, r.result].every(id => visible.get(id)?.species === species)),
  })).filter(group => group.recipes.length);
  return { crops, flowers, chains, gathering, flowerRecipes, tips: old.tips ?? [], sources: old.sources ?? [], harvestOnly: old.harvestOnly ?? [],
    fertilizers: (config.fertilizers ?? []).map(({ description, ...x }) => ({ ...x, desc: description })),
    watering: { neighbors: config.watering?.neighbors ?? [], visitors: config.watering?.visitors ?? [],
      visitorDisplayDenominator: old.watering?.visitorDisplayDenominator ?? 4, note: old.watering?.note },
  };
}

function routes({ flowers, flowerRecipes }) {
  const plants = index(flowers, 'plantId');
  return [...flowerRecipes].sort((a, b) => Number(b.species === '百子莲') - Number(a.species === '百子莲')).map(({ species, recipes }) => {
    const results = index(recipes, 'result');
    const parents = new Set(recipes.flatMap(x => [x.parentA, x.parentB]));
    const routes = recipes.filter(x => !parents.has(x.result)).map(({ result }) => {
      const steps = new Map();
      function visit(id) {
        const step = results.get(id);
        if (!step || steps.has(id)) return;
        steps.set(id, step);
        visit(step.parentA);
        visit(step.parentB);
      }
      visit(result);
      return { goal: plants.get(result), steps: [...steps.values()].reverse().map(x => [x.parentA, x.parentB, x.result].map(id => plants.get(id))) };
    });
    return { species, routes };
  });
}
