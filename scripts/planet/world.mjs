import { islandFacts } from '../../src/lib/starsea-facts.ts';
// Local projections only. The source lists own membership, including explicit empty lists.
const index = (rows = [], key = 'id') => new Map(rows.map(row => [row[key], row]));
function groups(rows, key) {
  const result = new Map();
  for (const row of rows) {
    if (!result.has(row[key])) result.set(row[key], []);
    result.get(row[key]).push(row);
  }
  return result;
}
const sum = (rows, key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
const byLevel = (a, b) => a.level - b.level;
const byId = (a, b) => a.id - b.id;
const named = ({ id, name }) => ({ id, name });

function itemCatalog({ data, image }, model) {
  const result = new Map();
  for (const key of ['items/materials', 'items/currencies', 'items/appearance', 'items/furniture', 'creatures/species']) {
    for (const { id, name, image: hash } of data[`${key}.json`]) result.set(id, { name, icon: hash && image(hash) });
  }
  for (const rows of [model.gardening.gathering, model.creatures, model['design-cards'], model.furniture.items, model.appearance.items]) {
    for (const { id, name, icon } of rows ?? []) result.set(id, { name, icon });
  }
  for (const { productId, name, icon } of model.cooking.recipes) result.set(productId, { name, icon });
  for (const { seedId, seedName, icon } of model.gardening.chains) result.set(seedId, { name: seedName, icon });
  for (const { materialId, materialName, materialIcon } of model.gardening.flowers) result.set(materialId, { name: materialName, icon: materialIcon });
  for (const crop of model.gardening.crops) for (const { fruitId, fruitName, icon } of crop.variants) result.set(fruitId, { name: fruitName, icon });
  return result;
}

function travel({ data, base, image, revision }, model, catalog) {
  const source = data['world/islands.json'];
  const landing = data['world/travel.json'].landingCost;
  const names = index(source);
  const neighbors = index(model.neighbors, 'npcId');
  const zones = new Map(), mapped = new Set();
  const maps = [];
  for (const { id, name, background, islands, encounters = [] } of data['world/regions.json'].regions) {
    const src = background?.image && image(background.image);
    const points = [];
    for (const { islandId, x, y, image: hash, unlockVisits } of islands) {
      zones.set(islandId, name);
      const icon = hash && image(hash);
      if (!src || !icon || !names.has(islandId) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      mapped.add(islandId);
      points.push({ id: islandId, name: names.get(islandId).name, x, y, icon, unlockVisits });
    }
    for (const { islandId } of encounters) zones.set(islandId, name);
    if (points.length) maps.push({ id, name, points,
      background: { src, width: background.width, height: background.height, source: background.credit },
      encounters: encounters.flatMap(({ neighborId, islandId, restriction }) => neighbors.has(neighborId) && names.has(islandId)
        ? [{ neighborId, neighbor: neighbors.get(neighborId).name, island: names.get(islandId).name, note: restriction }] : []),
    });
  }
  const species = index(model.creatures), flowers = index(model.gardening.flowers, 'materialId');
  const fruits = index(model.gardening.crops.flatMap(crop => crop.variants), 'fruitId');
  const seeds = index([...model.gardening.chains, ...model.gardening.crops], 'seedId'), gathering = index(model.gardening.gathering);
  const cards = index(model['design-cards']), previous = index(base.starseaTravel.islands);
  const guide = [], islands = [], star = [], seedLocations = [];
  for (const row of source) {
    const { id, name, en: nameEn, region, theme: themeRaw, islandType, sceneId, abundanceChest } = row;
    const weights = [];
    for (const { level, weight } of row.levelWeights) weights[level] = weight;
    const creatures = row.creatureIds.flatMap(creatureId => {
      const item = species.get(creatureId);
      return item ? [{ itemId: creatureId, creatureId, field: '26', confidence: '关联', name: item.name, en: item.en, icon: item.icon }] : [];
    });
    const itemIdsByField = { 26: [], 27: [] };
    const resources = { id, name, region };
    const old = previous.get(id)?.resources;
    function add(group, item) { (resources[group] ??= []).push(item); }
    for (const { itemId, field, name: label } of row.resources) {
      (itemIdsByField[field] ??= []).push(itemId);
      const item = { id: itemId, name: catalog.get(itemId)?.name ?? label, icon: catalog.get(itemId)?.icon,
        detail: `客户端岛屿配置 ed.obb 表 667，字段 ${field}` };
      if (row.creatureIds.includes(itemId)) {
        if (species.has(itemId)) add('creatures', { ...item, markKind: 'creatures', href: `/creatures/${itemId}/` });
        continue;
      }
      const flower = flowers.get(itemId), fruit = fruits.get(itemId), gather = gathering.get(itemId);
      if (flower) add('flowers', { ...item, plantId: flower.plantId, markKind: 'flowers', href: `/gardening/flowers/#flower-${flower.plantId}` });
      else if (fruit) add('plants', { ...item, plantId: fruit.plantId, markKind: 'crop-variants', href: `/gardening/crops/#fruit-${itemId}` });
      else if (seeds.has(itemId)) add('plants', { ...item, href: `/gardening/chains/#chain-${itemId}` });
      else if (gather) add(['树木', '灌木'].includes(gather.category) ? 'plants' : 'other',
        { ...item, markKind: gather.inCodex ? 'codex' : 'gathering', href: `/gathering/all/#gather-${itemId}` });
      else add('other', item);
    }
    // Only the explicitly annotated community references are independent of the client table.
    for (const item of old?.plants ?? []) {
      const seed = seeds.get(item.id);
      if (item.referenceOnly && seed && !row.resources.some(r => r.itemId === item.id)) {
        add('plants', { ...item, name: seed.seedName, icon: seed.icon });
      }
    }
    for (const { itemId, quantity } of abundanceChest?.items ?? []) {
      const prior = old?.abundanceChest?.find(x => x.id === itemId);
      const item = { id: itemId, name: catalog.get(itemId)?.name ?? prior?.name ?? `物品 ${itemId}`, quantity,
        icon: catalog.get(itemId)?.icon, detail: `丰饶宝箱奖励组 ${abundanceChest.groupId}（客户端表 575）` };
      if (cards.has(itemId)) Object.assign(item, { markKind: 'design-cards', href: `/design-cards/#design-card-${itemId}` });
      else if (seeds.has(itemId)) item.href = `/gardening/chains/#chain-${itemId}`;
      else item.href = prior?.href;
      add('abundanceChest', item);
    }
    for (const [key, source] of [['plants', '岛屿资源'], ['abundanceChest', '丰饶宝箱']]) {
      for (const item of resources[key] ?? []) if (item.name.endsWith('种子')) seedLocations.push({ ...item, islandId: id, island: name, source });
    }
    const others = ['flowers', 'plants', 'other'].flatMap(key => (resources[key] ?? []).filter(r => !r.referenceOnly).map(named));
    guide.push({ id, name, region, weights, creatures: creatures.map(c => ({ id: c.creatureId, name: c.name })), resources: others });
    islands.push({ id, name, nameEn, region, theme: themeRaw, themeRaw, sceneId, itemIdsByField, creatures, images: imageRows(row, image) });
    star.push({ id, name, nameEn, region: region === 'NPC' ? '友邻相关' : region, themeRaw, islandType,
      zone: zones.get(id), mapped: mapped.has(id), resources, islet: { weights } });
  }
  return { islands, fieldIslets: { dataRevision: revision, landing, islands: guide }, starseaTravel: { islands: star, maps, seeds: seedLocations, landing } };
}

function imageRows(row, image) {
  return (row.images ?? []).map(image).filter(Boolean).map(url => ({ url }));
}

function souvenirs({ data, base, revision }, catalog) {
  const source = data['activities/souvenirs.json'], details = data['activities/souvenir-rewards.json'];
  const prior = base.fieldSouvenirs;
  const rewards = index(details.rewards), offers = index(details.exchanges);
  const labels = index([...prior.exchanges, ...prior.routes.flatMap(r => r.levels.flatMap(l => l.rewards))], 'itemId');
  const project = ({ id, itemId, quantity }) => ({ id, itemId, name: catalog.get(itemId)?.name ?? labels.get(itemId)?.name ?? `物品 ${itemId}`, qty: quantity });
  const routes = source.routes.map(({ npcId, name, rewardIds }) => {
    const rows = rewardIds.map(id => rewards.get(id)).filter(r => r?.npcId === npcId && r.currencyId === source.currency.id);
    let totalCost = 0;
    const levels = [...groups(rows, 'level')].sort(([a], [b]) => a - b).map(([level, items]) => {
      const cost = sum(items, 'cost');
      totalCost += cost;
      return { level, cost, cumulativeCost: totalCost, rewards: items.map(project) };
    });
    return { npcId, name, totalCost, levels };
  });
  const exchanges = source.exchangeIds.map(id => offers.get(id)).filter(o => o?.currencyId === source.bell.id).map(o => ({ ...project(o), cost: o.cost }));
  return { dataRevision: revision, season: source.season, currency: source.currency, bell: source.bell, routes, totalCost: sum(routes, 'totalCost'),
    exchanges, notes: prior.season === source.season ? prior.notes : [] };
}

function seasonData({ data, image }, field) {
  const { name, subtitle, passName, passDescription, volumes, chapters, images } = data['activities/season.json'];
  const quests = index(data['activities/quests.json']);
  const same = name === field.season;
  return { name, subtitle, passName, passDesc: passDescription, volumes, images: imageRows({ images }, image),
    souvenirs: same ? { season: name, currency: { name: field.currency.name }, totalCost: field.totalCost } : undefined,
    chapters: chapters.map(({ taskIds, cardImage, photoImage, ...chapter }) => {
      const questTitles = taskIds.flatMap(id => {
        const title = quests.get(id)?.title?.trim();
        return title ? [{ id, title }] : [];
      });
      // 仅关联同季任务标题中唯一命中的纪念礼友邻。
      const matches = same ? field.routes.filter(r => questTitles.some(q => q.title.includes(r.name))) : [];
      const route = matches[0];
      const souvenir = matches.length === 1
        ? { npcId: route.npcId, name: route.name, totalCost: route.totalCost, levelCount: route.levels.length } : undefined;
      return { ...chapter, cardImage: image(cardImage), photoImage: image(photoImage), questTitles, souvenir };
    }),
  };
}

function fieldSeason({ data, base, revision }) {
  const seasons = ['春季', '夏季', '秋季', '冬季'];
  // The site calendar begins at public launch. The client also includes beta periods.
  const launch = base.fieldSeason.calendar[0]?.start;
  const calendar = data['world/calendar.json'].map(({ seasonEnum, start, end }) => ({
    season: seasons[seasonEnum - 1], start: start.replace(' ', 'T') + '+08:00',
    endExclusive: new Date(Date.parse(end.replace(' ', 'T') + 'Z') + 1000).toISOString().slice(0, 19) + '+08:00',
  })).filter(row => row.season && (!launch || row.endExclusive > launch)).sort((a, b) => a.start.localeCompare(b.start));
  const creatures = data['creatures/species.json'].filter(r => r.season && r.season !== '未知').map(
    ({ id, name, category: cat, region, habitat, season, time, weather }) => ({ id, name, cat, region, habitat, season, time, weather,
      ...(region?.includes('沐雪季') ? { s1: true } : {}) }));
  const leaving = Object.fromEntries(seasons.map((season, i) => [season, creatures
    .filter(c => c.season.includes(season) && !c.season.includes(seasons[(i + 1) % 4])).map(c => c.id)]));
  return { dataRevision: revision, calendar, creatures, leaving, s1Note: base.fieldSeason.s1Note };
}

function progression({ data, base, revision }) {
  const prior = index(base.fieldLuca.levels, 'level');
  const luca = data['world/luca.json'];
  const costs = index(data['world/luca-levels.json'].levels, 'level');
  const fieldLuca = { revision, galaxies: luca.galaxies, levels: luca.levels.map(({ level, unlocks }) => ({
    level, buds: costs.get(level)?.costs.find(c => c.itemId === 200010)?.quantity ?? null,
    unlocks: unlocks.map(row => ({ description: prior.get(level)?.unlocks.find(x => x.galaxy === row.galaxy && x.title === row.title)?.description ?? '', ...row })),
  })) };
  let totalCost = 0;
  const levels = data['world/home-levels.json'].filter(r => !r.testLabel).sort(byLevel).map(({ id, level, name, indoor, outdoor, costs, scoreThreshold }) => {
    const cost = costs.find(c => c.itemId === 200002)?.quantity ?? null;
    totalCost += cost ?? 0;
    return { id, level, name, indoor: indoor?.replaceAll('*', '×'), outdoor: outdoor?.replaceAll('*', '×'),
      requiredScore: scoreThreshold ?? null, cost, cumulativeCost: totalCost };
  });
  const fieldHomes = { dataRevision: revision, currency: data['items/currencies.json'].find(r => r.id === 200002)?.name ?? base.fieldHomes.currency, totalCost, levels, criteria: data['world/homes.json'].criteria, notes: base.fieldHomes.notes };
  const mail = groups(data['characters/letters.json'], 'npcId');
  const residents = data['characters/neighbors.json'].flatMap(({ id: npcId, name }) => mail.has(npcId) ? [{ npcId, name,
    letters: mail.get(npcId).map(({ id, title, body }) => ({ id, title, body })) }] : []);
  const fieldFriends = { dataRevision: revision, residents, notes: base.fieldFriends.notes };
  const hair = data['items/hair.json'];
  const fieldHair = { dataRevision: revision, colors: hair.colors, flowers: hair.flowers, exchangeFlowers: hair.exchangeFlowers,
    modes: hair.modes.map(row => ({ description: base.fieldHair.modes.find(m => m.name === row.name && m.exchangeId === row.exchangeId)?.description ?? '', ...row })),
    notes: base.fieldHair.notes };
  return { fieldLuca, fieldHomes, fieldFriends, fieldHair };
}

function recorder({ data, revision }) {
  const { score, count, season } = data['collection/rewards.json'];
  const rewards = items => items.filter(i => i.itemId !== 200001).map(({ itemId: id, name, quantity }) => ({ id, name, quantity }));
  const milestones = rows => rows.map(({ threshold, items }) => ({ threshold, rewards: rewards(items) }));
  return { revision,
    levels: score.map(({ tier, threshold, title, items }) => ({ level: tier, threshold: threshold ?? null, title, rewards: rewards(items) })),
    categories: [...groups(count, 'tag')].map(([name, rows]) => ({ name, milestones: milestones(rows) })),
    seasons: [...groups(season, 'seasonId').values()].map(rows => ({ name: rows[0].seasonName,
      condition: `${rows[0].seasonName}收集度`, milestones: milestones(rows) })),
  };
}

function cookingFields({ data, base, revision, official }, catalog) {
  const source = data['cooking/recipes.json'];
  const stages = data['cooking/prices.json'].proficiencyBonuses.map((bonus, i) => ({
    ...(base.fieldCooking.stages[i] ?? { name: `阶段 ${i + 1}`, unlock: null }), bonusPercent: bonus / 100,
  }));
  const recipes = source.map(({ id, productId, name, tags, appliance, stamina }) => ({ id, productId, name, category: tags[0], appliance, stamina }));
  const miracles = new Map(source.filter(r => r.isMiracle).map(r => [r.tags[0], r.productId]));
  const categories = [...new Set([...miracles.keys(), ...recipes.map(r => r.category)])].map(name => ({ name, miracleProductId: miracles.get(name) ?? null }));
  const fieldCooking = { dataRevision: revision, stages, categories, recipes, notes: base.fieldCooking.notes };
  const fieldUses = { dataRevision: revision, items: {}, recipes: {}, furniture: {} };
  function item(id) {
    const old = base.fieldUses.items[id];
    const name = catalog.get(id)?.name ?? old?.name ?? `物品 ${id}`;
    const flags = old?.name === name ? { status: old.status, outsideCreatures: old.outsideCreatures } : {};
    return fieldUses.items[id] ??= { name, ...flags, recipes: {}, furniture: {} };
  }
  const conditions = index(data['cooking/ingredients.json'], 'condition');
  const tierNames = { purple: '紫色', blue: '蓝色', green: '绿色', gold: '金色', white: '白色' };
  for (const { id, name, productId, ingredients } of source) {
    const slots = {};
    for (const { slot, quantity, itemId, label, tier, condition } of ingredients) {
      const ids = itemId != null ? [itemId] : conditions.get(condition)?.itemIds ?? [];
      if (!ids.length) continue;
      slots[slot] = { qty: quantity, fixed: itemId != null, label: (tierNames[tier] ?? '') + label };
      for (const material of ids) (item(material).recipes[id] ??= []).push(slot);
    }
    if (Object.keys(slots).length) fieldUses.recipes[id] = { name, productId, inHomepageCodex: !!official('cooking', id), href: `/cooking/#recipe-${id}`, slots };
  }
  for (const { id, name, materials } of data['items/furniture.json']) {
    if (!materials?.length) continue;
    fieldUses.furniture[id] = { name, inHomepageCodex: !!official('furniture', id), href: `/furniture/#item-${id}` };
    for (const { itemId, quantity } of materials) item(itemId).furniture[id] = quantity;
  }
  fieldUses.icons = {};
  for (const ids of [fieldUses.items, fieldUses.furniture]) {
    for (const id of Object.keys(ids)) fieldUses.icons[id] = catalog.get(Number(id))?.icon;
  }
  for (const [id, row] of Object.entries(fieldUses.recipes)) fieldUses.icons[id] = catalog.get(row.productId)?.icon;
  return { fieldCooking, fieldUses };
}

function economy({ data, base, revision, schemaVersion }, catalog) {
  const old = base.fieldEconomy;
  const fishPrices = Object.fromEntries(data['economy/market.json'].filter(r => r.category === '鱼').map(r => [r.id, r.basePrice]));
  // 旧版仅提供部分货币。新版仅保留仍有对应物品的攻略说明。
  const annotations = index(old.currencies);
  const currencies = schemaVersion === '1.4.0' ? new Map() : new Map(annotations);
  for (const { id, name, description } of data['items/currencies.json']) {
    const prior = annotations.get(id);
    currencies.set(id, { id, name, desc: description, sources: prior?.sources ?? [], uses: prior?.uses ?? [] });
  }
  const wardrobe = data['economy/wardrobe.json'];
  const currencyId = wardrobe[0]?.currencyId ?? old.wardrobe.currencyId;
  const previous = index(old.wardrobe.items, 'itemId');
  const items = [...groups(wardrobe.filter(r => r.currencyId === currencyId), 'itemId')].map(([itemId, rows]) => {
    const prior = previous.get(itemId);
    const offers = rows.map(({ id, groupId, conditions }, i) => {
      const ref = prior?.offers.find(row => row[0] === id && row[1] === groupId);
      const conditional = conditions.some(c => c.type === 'SHOP_SALE_CONDITION_TRACKER_GOAL_DONE');
      return [id, groupId, ref?.[2] ?? i + 1, conditional ? ref?.[3] ?? null : null, conditional ? ref?.[4] ?? null : null];
    });
    return { itemId, name: rows[0]?.name ?? catalog.get(itemId)?.name ?? prior?.name ?? `物品 ${itemId}`, price: Math.min(...rows.map(r => r.price)), offers };
  }).sort((a, b) => a.itemId - b.itemId);
  return { dataRevision: revision, currencies: [...currencies.values()], fishPrices, wardrobe: { currencyId, items } };
}

function voyage({ data, base, revision, official }, catalog) {
  const details = data['economy/voyage-offers.json'];
  const links = index(details.pools, 'poolId'), rows = groups(details.offers, 'groupId');
  const previous = index(base.fieldVoyage.pools, 'poolId');
  const pools = data['economy/voyage.json'].pools.flatMap(pool => {
    const { poolId, currencyId, kind, setId } = pool;
    const link = links.get(poolId);
    if (!link || link.currencyId !== currencyId) return [];
    const { groupId } = link;
    const prior = previous.get(poolId);
    const sameSet = prior?.kind === kind && prior.setId === setId;
    const members = new Set(data[`items/${kind}-sets.json`].find(s => s.id === setId)?.memberIds);
    const offers = (rows.get(groupId) ?? []).filter(r => r.currencyId === currencyId).map(({ row, itemId, quantity, price, memberId: configured, name: currentName }) => {
      const old = sameSet && prior.offers.find(o => o.itemId === itemId);
      const memberId = members.has(itemId) ? itemId : configured === undefined ? old?.memberId : configured;
      const name = currentName ?? catalog.get(itemId)?.name ?? old?.name ?? `物品 ${itemId}`;
      const offer = { row, itemId, name, qty: quantity, price };
      if (members.has(memberId)) {
        offer.memberId = memberId;
        offer.tracked = !!official(kind, memberId);
        if (itemId !== memberId) offer.memberName = catalog.get(memberId)?.name ?? old?.memberName;
      }
      return offer;
    });
    return [{ ...pool, groupId, offers, setCost: sum(offers.filter(o => o.memberId != null), 'price'), poolCost: sum(offers, 'price') }];
  });
  return { dataRevision: revision, pools };
}

function decoration({ data, base }, model, catalog) {
  const old = base.decoration;
  const requests = index(old.plans.filter(p => p.kind !== 'habitat'));
  const tags = index(old.plans.flatMap(p => p.requirements.filter(r => r.tagId)), 'tagId');
  const plans = [];
  for (const { id: npcId, name: neighbor, requests: list = [], requestDetails } of data['characters/neighbors.json']) {
    const details = index(requestDetails);
    for (const { id, title, request, difficulty } of list) {
      const prior = requests.get(id)?.npcId === npcId ? requests.get(id) : undefined;
      const requirements = (details.get(id)?.requirements ?? []).map(({ sequence, quantity, parameter, itemId, itemName, group }) => {
        const ref = prior?.requirements.find(r => r.sequence === sequence && r.itemId === itemId && r.tagId === parameter);
        const row = { sequence, qty: quantity, required: ref?.required ?? group === '基础家具' };
        if (itemId != null) return { ...row, itemId, label: catalog.get(itemId)?.name ?? itemName };
        return { ...row, tagId: parameter, label: tags.get(parameter)?.label ?? `标签 ${parameter}`, candidateKey: `home-${parameter}` };
      });
      plans.push({ id, npcId, title, request, kind: difficulty === '基础委托' ? 'basic' : 'wish', neighbor, theme: prior?.theme ?? [], requirements });
    }
  }
  plans.sort(byId).push(...old.plans.filter(p => p.kind === 'habitat'));
  const removed = new Set(base.furnitureChunks.flat().map(r => r.id));
  const current = index(data['items/furniture.json']);
  const prices = new Map();
  for (const { itemId, price } of model.shop.products) if (price > 0 && price < (prices.get(itemId) ?? Infinity)) prices.set(itemId, price);
  const items = {};
  for (const row of model.furniture.items) {
    const { id, name, icon, mats = [] } = row;
    removed.delete(id);
    const source = current.get(id);
    const craftable = !!(row.craftable || mats.length);
    const themeTags = [...new Set([...(source?.defaultColorTags ?? []), ...(source?.materialTags ?? [])])];
    items[id] = { id, name, icon, craftable, themeTags, shopPrice: prices.get(id),
      sources: craftable ? [] : (row.prodSource || row.source)?.split(/[；\n]/).filter(Boolean) ?? old.items[id]?.sources ?? [],
      materials: mats.map(({ id, name, qty, icon }) => ({ id, name, qty, icon: icon || catalog.get(id)?.icon })) };
  }
  for (const row of Object.values(old.items)) {
    if (removed.has(row.id) || items[row.id]) continue;
    const ref = catalog.get(row.id);
    items[row.id] = ref ? { ...row, name: ref.name, icon: ref.icon ?? row.icon } : row;
  }
  const candidates = Object.fromEntries(Object.entries(old.candidates).map(([key, ids]) => [key, ids.filter(id => items[id])]));
  return { plans, items, candidates };
}

function shopping({ data, image, entity }, model) {
  const products = index(model['loomix-shopping']);
  const channels = new Map();
  for (const row of data['economy/tv-shopping.json']) {
    const { itemId: id, channel, category } = row;
    const label = [channel, category].filter(Boolean).join(' · ');
    const product = products.get(id);
    const item = entity(row);
    if (!channels.has(label)) channels.set(label, []);
    const anchors = product?.anchors?.length ? product.anchors : [product?.anchor ?? `tv-${id}`];
    for (const anchor of anchors) channels.get(label).push({ id, name: item.name ?? product?.name, icon: image(item.image) || product?.icon, anchor });
  }
  return [...channels].map(([channel, items]) => ({ channel, items, paths: [] }));
}

export function world(ctx, model) {
  const { data, base, image } = ctx;
  const catalog = itemCatalog(ctx, model);
  const { islands, fieldIslets, starseaTravel } = travel(ctx, model, catalog);
  starseaTravel.islands.forEach(islandFacts(model));
  const fieldSouvenirs = souvenirs(ctx, catalog);
  const previous = index(base.achievements);
  const achievements = data['activities/achievements.json'].map(({ description, tiers, ...row }) => {
    const prior = previous.get(row.id);
    const tracker = prior?.tracker && prior.desc === description ? { ...prior.tracker, goals: tiers.map(t => t.target) } : undefined;
    return { ...row, desc: description, tracker, tiers: tiers.map(t => {
      const ref = prior?.tiers.find(old => old.tier === t.tier && old.target === t.target);
      return ref ? { rawRewardValue: ref.rawRewardValue, ...t } : t;
    }) };
  });
  const activities = data['activities/events.json'].map(({ description, images, ...row }) => ({
    ctaText: null, itemPairsField12: [], ...row, desc: description, images: imageRows({ images }, image),
  }));
  return {
    world: { islands, activities, season: seasonData(ctx, fieldSouvenirs), tvShopping: shopping(ctx, model) },
    starseaTravel, achievements, decoration: decoration(ctx, model, catalog),
    events: base.events, fieldCodes: base.fieldCodes,
    fieldIslets, fieldSouvenirs, fieldSeason: fieldSeason(ctx), fieldRecorder: recorder(ctx),
    fieldVoyage: voyage(ctx, catalog), fieldEconomy: economy(ctx, catalog),
    ...progression(ctx), ...cookingFields(ctx, catalog),
  };
}
