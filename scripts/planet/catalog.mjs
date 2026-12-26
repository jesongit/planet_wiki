// Keep the runtime independent of the build-time TypeScript loaders and local assets.
const furnitureOrder = ['起居', '功能家具', '硬装', '装饰物', '绿植', '户外布设', '其他'];
const appearanceOrder = ['连体装', '上装', '下装', '袜子', '鞋子', '饰品', '头发', '眉毛', '眼睛', '工具'];
const shelfOrder = [1, 6, 3, 4, 5];
const supplementalKinds = ['gift-boxes', 'entertainment', 'planet-decorations', 'avatars', 'titles', 'building-blueprints', 'ground-designs'];
const qualities = [['white', '白色'], ['blue', '蓝色'], ['purple', '紫色'], ['gold', '金色'], ['prismatic', '焕彩']];
const quality = rank => Number.isInteger(rank) && qualities[rank] ? { tier: qualities[rank][0], label: qualities[rank][1] } : undefined;
const byId = (rows = []) => new Map(rows.map(row => [row.id, row]));
const unique = values => [...new Set(values.filter(Boolean))];
const compareId = (a, b) => a.id - b.id;
const search = (kind, query) => `/${kind}/?q=${encodeURIComponent(query)}`;
const identity = (old, row) => old?.name === row.name ? old : undefined;

function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups;
}

function categoryOf(kind, { tag2 = '', tag, category, group }) {
  const primary = tag2.split(',')[0];
  if (kind === 'furniture') return furnitureOrder.includes(primary) ? primary : group === '地板与墙面' ? '硬装' : '其他';
  if (['连体装', '上装', '下装', '袜子', '鞋子', '眼睛', '眉毛'].includes(primary)) return primary;
  if (['发型', '发型解锁卡'].includes(primary)) return '头发';
  if (['眼睛解锁卡', '瞳色解锁卡'].includes(primary)) return '眼睛';
  if (primary === '面饰' || ['饰品手持', '头饰帽饰'].includes(category)) return '饰品';
  if (category === '工具皮肤') return '工具';
  if (tag === '眉毛') return '眉毛';
}

// Only item IDs share this namespace. Offer, set, quest and collection entry IDs do not.
function itemIndex({ data, image }) {
  const items = new Map();
  function add({ id, name, image: ref, qualityRank }, kind) {
    if (id == null || !name?.trim() || items.has(id)) return;
    items.set(id, { name: name.trim(), icon: image(ref), kind, qualityRank });
  }
  for (const kind of ['furniture', 'appearance']) {
    for (const row of data[`items/${kind}.json`] ?? []) add(row, kind);
  }
  const icons = byId(data['items/design-card-icons.json']);
  for (const row of data['items/furniture.json'] ?? []) add({ id: row.cardId, name: row.cardName, image: icons.get(row.cardId)?.image });
  for (const path of ['items/materials', 'creatures/species', 'plants/gathering', 'plants/crops', 'plants/chains', 'plants/flowers', 'plants/variants', 'items/actions', ...supplementalKinds.map(k => `items/${k}`), 'items/currencies']) {
    for (const row of data[`${path}.json`] ?? []) add(row);
  }
  for (const row of data['cooking/recipes.json'] ?? []) {
    add({ id: row.id, name: row.itemName, image: row.image });
    add({ id: row.productId, name: row.name, image: row.image });
  }
  for (const row of data['plants/variants.json'] ?? []) add({ id: row.fruitId, name: row.fruitName, image: row.image });
  for (const row of data['plants/flowers.json'] ?? []) {
    add({ id: row.materialId, name: row.materialName });
    add({ id: row.budId, name: row.budName });
  }
  for (const row of data['plants/chains.json'] ?? []) for (const stage of row.stages ?? []) add(stage);
  for (const row of data['economy/shops.json']?.items ?? []) add(row);
  for (const row of data['economy/bazaar.json'] ?? []) add({ ...row, id: row.itemId });
  return items;
}

function shopData(data, items, quests) {
  const source = data['economy/shops.json'] ?? {};
  const details = data['economy/shop-details.json'] ?? {};
  const shelves = (source.tabs ?? []).map(({ id, title }) => ({ id, title })).sort(compareId);
  const tabs = byId(shelves);
  const pagesByGroup = byId(details.groups);
  const groups = (source.groups ?? []).map(({ id, tabId }) => ({
    id, shelfId: tabId, pages: (pagesByGroup.get(id)?.pages ?? []).map(({ id, refresh }) => ({ id, daily: refresh === 'STORE_PAGE_DAILY_REFRESH' })),
  }));
  const groupsById = byId(groups);
  const offers = byId(details.offers);
  const trackers = byId(details.trackers);
  function condition({ trackerId, parameterRaw, typeRaw }) {
    const tracker = trackers.get(trackerId) ?? {};
    const taskIds = tracker.taskIds ?? (tracker.taskId == null ? [] : [tracker.taskId]);
    return {
      counter: tracker.counterType ?? typeRaw, goals: tracker.goals ?? [], goalIndex: Number(parameterRaw?.split(',')[1] ?? 0),
      threshold: tracker.threshold, tasks: taskIds.map(id => ({ id, title: quests.get(id)?.title?.trim() || undefined })),
      items: (tracker.itemIds ?? []).map(id => ({ id, name: items.get(id)?.name })),
      chefLevel: tracker.level, habitatId: tracker.habitatId, requiredTrackers: tracker.trackerIds?.length,
    };
  }
  const products = new Map();
  for (const { id: rowId, groupId, itemId } of source.offers ?? []) {
    const group = groupsById.get(groupId);
    const shelfId = group?.shelfId;
    const shelf = tabs.get(shelfId)?.title;
    const item = items.get(itemId);
    if (!shelf || !item) continue;
    const detail = offers.get(rowId);
    const price = detail?.rawField10 ?? 0;
    const key = `${itemId}:${shelfId}`;
    if (!products.has(key)) products.set(key, {
      itemId, shelfId, shelf, name: item.name, icon: item.icon, href: item.kind ? search(item.kind, item.name) : undefined,
      quality: item.kind ? quality(item.qualityRank) : undefined, price, rowIds: [], offers: [],
    });
    const product = products.get(key);
    if (price && (!product.price || price < product.price)) product.price = price;
    product.rowIds.push(rowId);
    product.offers.push({ rowId, groupId, price, daily: group.pages.some(page => page.daily), conditions: (detail?.conditions ?? []).map(condition) });
  }
  return { shelves, groups, products: [...products.values()].sort((a, b) => a.itemId - b.itemId || shelfOrder.indexOf(a.shelfId) - shelfOrder.indexOf(b.shelfId)) };
}

function shopFacts(products, groups) {
  const offers = products.flatMap(product => product.offers).sort((a, b) => a.rowId - b.rowId);
  const pages = offers.flatMap(offer => groups.get(offer.groupId).pages).sort(compareId);
  const shopTabs = unique([...products].sort((a, b) => a.rowIds[0] - b.rowIds[0]).map(product => product.shelf));
  const dailyShopPages = unique(pages.filter(page => page.daily).map(page => page.id));
  const dailyShopProducts = offers.filter(offer => offer.daily).map(offer => offer.rowId);
  const shop = [];
  if (offers.length) shop.push(['同号商店商品（配置）', offers.map(o => `${o.rowId}（货组 ${o.groupId}）`).join('、')]);
  if (pages.length) shop.push(['商品所属商店页面（配置）', unique(pages.map(p => p.id)).join('、')]);
  if (dailyShopProducts.length) shop.push(['每日刷新商品（配置）', offers.filter(o => o.daily).map(o => `商品 ${o.rowId}（商店页 ${groups.get(o.groupId).pages.filter(p => p.daily).map(p => p.id).join('、')}）`).join('；')]);
  if (shopTabs.length) shop.push(['格连商店页签（配置）', shopTabs.join('、')]);
  return { shop, shopTabs, dailyShopPages, dailyShopProducts };
}

function properties(details) {
  return [[details?.defaultColorTags, 'tag-purple'], [details?.materialDisplayTags ?? details?.materialTags, 'tag-gold'], [details?.styleTags, 'tag-green']]
    .flatMap(([tags, tone]) => tags?.length ? [{ text: tags.join('、'), tone }] : []);
}

function furnitureFields(row, old, { quests, neighbors, quantity, dailyDecor }) {
  const { craftable = false, cardId = null, cardName = '', cardSource = '', productSource = '', width, depth, defaultColorTags = [], materialTags = [] } = row;
  const materialDisplayTags = materialTags.map(tag => tag === '纸制' ? '纸质' : tag);
  const furnitureDetails = { defaultColorTags, materialTags, materialDisplayTags, size: width != null && depth != null ? { width, depth } : undefined };
  const subcategories = unique([row.tag2?.split(',')[1], ...(row.tag ?? '').split(',')].map(tag => tag?.trim()));
  if (dailyDecor.has(row.id)) subcategories.push('日用装饰');
  const mats = (row.materials ?? []).map(part => quantity(part));
  const questSources = (row.cardQuestSources ?? []).map(({ taskId, chapterId, groupId, quantity }) => ({ taskId, chapterId, groupId, qty: quantity }));
  const questTitles = unique(questSources.map(source => source.taskId)).flatMap(id => {
    const title = quests.get(id)?.title?.trim();
    return title ? [{ id, title }] : [];
  });
  const neighborSources = (row.neighborSources ?? []).flatMap(({ npcId, sourceText }) => {
    const name = neighbors.get(npcId)?.name;
    const kind = sourceText.endsWith('赠礼获得') ? '赠礼' : '其他';
    return name ? [{ npcId, name, sourceText, kind, label: kind === '其他' ? sourceText : name + kind, href: `/neighbors/${npcId}/` }] : [];
  });
  return {
    group: row.group, craftable, cardId, cardName, cardSource, prodSource: productSource, mats, matsText: mats.map(m => `${m.name} ×${m.qty}`).join('；'),
    questSources: cardId != null || questSources.length ? questSources : undefined, questTitles, neighborSources, furnitureDetails, propertyTags: properties(furnitureDetails),
    status: old?.source === row.obtain && old?.cardId === cardId ? old?.status : undefined,
    filterValues: { subcategory: subcategories.join('、'), color: defaultColorTags.join('、'), material: materialDisplayTags.join('、') },
  };
}

function decor(kind, context) {
  const { data, base, image, official, products, groups, tv } = context;
  const furniture = kind === 'furniture';
  const previous = byId((base[`${kind}Chunks`] ?? []).flat());
  const previousSets = byId(base[`${kind}Sets`]);
  const sourceSets = data[`items/${kind}-sets.json`] ?? [];
  const setsById = byId(sourceSets);
  const entries = byId((data['collection/entries.json'] ?? []).filter(entry => entry.category === kind));
  const pools = new Map((data['economy/voyage.json']?.pools ?? []).map(pool => [pool.poolId, pool]));
  const items = (data[`items/${kind}.json`] ?? []).map(row => {
    const { id, name, en = '', tag = '', tag2 = '', obtain: source = '' } = row;
    const old = identity(previous.get(id), row);
    const set = setsById.get(row.setId);
    const record = official(kind, id);
    const entry = entries.get(record?.entryId ?? id);
    const points = record?.points;
    const pool = pools.get(entry?.activityReference?.id);
    const activity = pool && `${pool.name} · ${pool.poolId}`;
    const facts = shopFacts(products.get(id) ?? [], groups);
    const road = [];
    if (row.group === '道路解锁') {
      // Road unlocks have their own store section, even when a page refreshes daily.
      const paths = (context.ground.get(id) ?? []).filter(r => /^ground-\d+$/.test(r.id)).map(r => r.id.slice(7));
      if (paths.length) road.push(['道路铺设配置', paths.join('、')]);
      const offers = (products.get(id) ?? []).flatMap(p => p.rowIds);
      if (offers.length) road.push(['道路商店配置', offers.join('、')]);
      facts.shopTabs = [];
      facts.shop = facts.shop.filter(([label]) => label === '每日刷新商品（配置）');
    }
    const daily = facts.dailyShopPages.length > 0;
    const shopTitle = facts.shopTabs.length ? facts.shopTabs.map(title => `所在页签：${title}`).join('\n') + (daily ? `\n每日刷新货架 · 商店页 ${facts.dailyShopPages.join('、')}` : '') : undefined;
    const fields = furniture ? furnitureFields(row, old, context) : { category: row.category, appearanceDetails: row.appearanceDetails, propertyTags: properties(row.appearanceDetails) };
    const tasks = fields.questTitles ?? [];
    const rewards = fields.neighborSources ?? [];
    const acquire = unique([!rewards.some(r => r.sourceText === source) && source, ...tasks.map(t => `任务 · ${t.title}`), ...rewards.map(r => r.label), shopTitle && '格连商店购买']);
    const sources = source ? source.split('；') : [];
    const extra = [];
    if (!furniture && set) extra.push(['所属套装', set.name]);
    if (source) extra.push(['获取方式（配置）', source]);
    if (points != null) extra.push(['配置收藏积分', String(points)]);
    if (activity) extra.push(['关联卡池（配置）', activity]);
    return {
      id, name, en, tag, tag2, source, desc: row.description ?? '', icon: image(row.image), iconBig: image(row.largeImage),
      setId: set?.id ?? null, setName: set?.name ?? '', decorQualityRank: row.qualityRank, ...fields,
      tvPage: tv.get(id)?.map(t => `${t.channel} → ${t.category}`).join('；'),
      catalogCategory: categoryOf(kind, row), shopTitle, daily, acquire,
      acquirePending: fields.status === '未核实' || (!source && !tasks.length && !rewards.length), inHomepageCodex: Boolean(record),
      codexFacts: entry || record ? { id, sources, objectives: [], milestones: [], researchPools: [], itemRewardPools: [], road, extra,
        ...facts, points, suite: set && { id: set.id, name: set.name }, activity } : undefined,
    };
  });
  const order = [...(furniture ? furnitureOrder : appearanceOrder), undefined];
  items.sort((a, b) => {
    const subA = a.tag2.split(',')[1] ?? '';
    const subB = b.tag2.split(',')[1] ?? '';
    return Number(b.inHomepageCodex) - Number(a.inHomepageCodex) || order.indexOf(a.catalogCategory) - order.indexOf(b.catalogCategory)
      || (furniture && (Number(Boolean(b.codexFacts?.activity)) - Number(Boolean(a.codexFacts?.activity)) || (subA < subB ? -1 : subA > subB ? 1 : 0)))
      || (b.codexFacts?.points ?? -1) - (a.codexFacts?.points ?? -1) || compareId(a, b);
  });
  items.forEach((item, index) => { item.catalogRank = index; });
  const lookup = byId(items);
  const sets = sourceSets.map(row => {
    const old = identity(previousSets.get(row.id), row);
    const parts = (row.memberIds ?? []).map(id => lookup.get(id)).filter(Boolean);
    const sameMembers = old?.members?.length === parts.length && parts.every((part, index) => old.members[index].id === part.id);
    return {
      id: row.id, name: row.name, en: row.en ?? '', icon: image(row.image), iconBig: image(row.largeImage ?? row.image), desc: row.description ?? '', source: row.obtain,
      ...(!furniture && { frames: (row.frames ?? []).map(ref => image(ref)).filter(Boolean) }), outsideCount: parts.filter(item => !item.inHomepageCodex).length,
      decorQualityRank: row.qualityRank ?? (sameMembers ? old.decorQualityRank : undefined),
      members: parts.map(({ id, name, en, icon, source }) => ({ id, name, en, icon, source })),
    };
  });
  return { items, sets };
}

function trade({ data, base, image, entity }) {
  const bazaar = (data['economy/bazaar.json'] ?? []).map(row => {
    const { name, en, image: ref, category, tag, price, action, rank } = entity(row);
    const id = row.itemId;
    return { id, offerId: row.id, name, en, icon: image(ref), category, tag, price, action, rank,
      anchor: `bazaar-${id}`, quality: quality(rank), currency: '街乐果冻', relatedHref: action ? `/actions/#action-${id}` : undefined, relatedLabel: '动作图鉴' };
  }).sort(compareId);
  // The feed omits page numbers. A single item can appear in several channels.
  const key = (id, channel, category) => JSON.stringify([id, channel, category]);
  const anchorsByKey = new Map((base['loomix-shopping'] ?? []).map(row => [key(row.id, row.channel, row.category), row.anchors]));
  const loomix = (data['economy/tv-shopping.json'] ?? []).map(row => {
    const { itemId: id, name, image: ref, tag, channel, category, rank, price } = entity(row);
    const old = anchorsByKey.get(key(id, channel, category));
    const anchors = old?.length ? [...old] : [`tv-${channel}-${category}-${id}`];
    return { id, name, icon: image(ref), tag, channel, category, rank, price, anchors, anchor: anchors[0], quality: quality(rank), currency: '足迹' };
  });
  return { bazaar, loomix };
}

function supplemental(context, furniture, bazaar, loomix) {
  const { data, base, image, quantity, products, tv, neighbors } = context;
  const result = { 'bazaar-shop': bazaar, 'loomix-shopping': loomix };
  const icons = byId(data['items/design-card-icons.json']);
  const cards = new Map();
  for (const item of furniture.items) {
    const { cardId: id, cardName: name } = item;
    if (id == null || !name || cards.has(id)) continue;
    cards.set(id, { id, name, icon: image(icons.get(id)?.image), source: item.cardSource, anchor: `design-card-${id}`,
      category: item.catalogCategory, relatedHref: search('furniture', item.id), relatedLabel: `制作 ${item.name}` });
  }
  result['design-cards'] = [...cards.values()].sort(compareId);
  const boxes = new Map();
  for (const kind of supplementalKinds) {
    const previous = byId(base[kind]);
    result[kind] = (data[`items/${kind}.json`] ?? []).map(row => {
      const { id, name, en, category, group, description: desc, obtain: source } = row;
      const old = identity(previous.get(id), row);
      const item = { id, name, en, category, group, desc, source, icon: image(row.image), anchor: `catalog-${id}` };
      if (kind === 'gift-boxes') {
        const fallback = byId(old?.rewards);
        item.rewards = (row.rewards ?? []).map(reward => quantity(reward, fallback.get(reward.itemId)));
        if (row.choiceCount != null) item.choiceCount = row.choiceCount;
        else if (old?.choiceCount && old.rewards?.length === item.rewards.length && item.rewards.every(r => fallback.has(r.id))) item.choiceCount = old.choiceCount;
        for (const reward of item.rewards) if (!boxes.has(reward.id)) boxes.set(reward.id, item);
      }
      if (kind === 'entertainment' && boxes.has(id)) {
        const box = boxes.get(id);
        item.relatedHref = `/gift-boxes/#${box.anchor}`;
        item.relatedLabel = `${box.name}可能开出`;
      }
      if (kind === 'ground-designs') {
        if (category === '路面') item.planting = row.planting;
        const itemId = context.groundIds.get(id);
        if (itemId != null) item.itemId = itemId;
        const product = products.get(itemId)?.find(p => source === `格连商店 · ${p.shelf}`);
        const offer = tv.get(itemId)?.find(t => source === `${t.channel} · ${t.category}`);
        if (product) Object.assign(item, { relatedLabel: '格连商店', relatedHref: `/shop/#${product.rowIds[0]}` });
        else if (offer) Object.assign(item, { relatedLabel: offer.channel, relatedHref: `/loomix-shopping/#${offer.anchor}` });
      }
      return item;
    });
  }
  const previous = byId(base.actions);
  const exchanges = new Set(bazaar.filter(x => x.action).map(x => x.id));
  const seasonal = group(data['activities/souvenir-rewards.json']?.rewards ?? [], x => x.itemId);
  const currency = data['activities/souvenirs.json']?.currency;
  const sets = byId(data['items/appearance-sets.json']);
  const events = byId(data['activities/events.json']);
  result.actions = (data['items/actions.json'] ?? []).map(row => {
    const { id, name, en, category } = row;
    const sources = [];
    if (exchanges.has(id)) sources.push({ text: '街市商店兑换', href: `/bazaar-shop/#bazaar-${id}` });
    const box = boxes.get(id);
    if (box) sources.push({ text: `${box.name}（配置掉落）`, href: `/gift-boxes/#${box.anchor}` });
    // Preserve curated hints only for the same action and still-valid targets.
    for (const hint of row.sources ?? identity(previous.get(id), row)?.sources ?? []) {
      const { href = '', text } = hint;
      if (href.startsWith('/bazaar-shop/') || href.startsWith('/gift-boxes/') || href === '/world/#season') continue;
      const npc = href.match(/^\/neighbors\/(\d+)\//);
      const suit = href.match(/^\/appearance\/sets\/(\d+)\//);
      const event = href.match(/^\/world\/#activity-(\d+)/);
      if (npc && (text.includes('纪念礼') || !text.includes(neighbors.get(Number(npc[1]))?.name))) continue;
      if (suit && !text.includes(sets.get(Number(suit[1]))?.name)) continue;
      if (event && !events.has(Number(event[1]))) continue;
      sources.push(hint);
    }
    for (const reward of seasonal.get(id) ?? []) {
      const npc = neighbors.get(reward.npcId);
      if (!npc) continue;
      const isSeason = currency && currency.id === reward.currencyId;
      const season = data['activities/souvenirs.json']?.season ?? data['activities/season.json']?.name;
      const unit = isSeason ? currency.name : context.items.get(reward.currencyId)?.name ?? (reward.currencyId === 200025 ? '白色阿奇宝' : undefined);
      const cost = unit && reward.cost != null ? `（${reward.cost} 个${unit}）` : '';
      const text = isSeason ? `${season ? season + '·' : ''}${npc.name}纪念礼` : `${npc.name}的友邻纪念礼`;
      sources.push({ text: text + cost, href: isSeason ? '/world/#season' : `/neighbors/${npc.id}/` });
    }
    return { id, name, en, category, icon: image(row.image), anchor: `action-${id}`, sources };
  });
  return result;
}

export function catalog(ctx) {
  const { data, base = {}, image, entity, revision } = ctx;
  const items = itemIndex(ctx);
  const quests = byId(data['activities/quests.json']);
  const neighbors = byId(data['characters/neighbors.json']);
  const shop = shopData(data, items, quests);
  const { bazaar, loomix } = trade({ ...ctx, base });
  const dailyDecor = new Set((base.furnitureChunks ?? []).flat().filter(old => old.filterValues?.subcategory?.split('、').includes('日用装饰') && items.get(old.id)?.name === old.name).map(old => old.id));
  function quantity({ itemId: id, name, image: ref, quantity: qty }, fallback) {
    const item = items.get(id);
    return { id, qty, name: name ?? item?.name ?? fallback?.name ?? String(id), icon: ref ? image(ref) : item?.icon ?? '' };
  }
  const oldGround = byId(base['ground-designs']);
  const groundIds = new Map();
  const roads = byId((data['items/furniture.json'] ?? []).filter(row => row.group === '道路解锁'));
  const ground = group(data['items/ground-designs.json'] ?? [], row => {
    const old = identity(oldGround.get(row.id), row);
    const itemId = row.itemId ?? (ctx.schemaVersion !== '1.4.0' && old?.category === row.category && roads.has(old?.itemId) ? old.itemId : undefined);
    groundIds.set(row.id, itemId);
    return itemId;
  });
  const context = { ...ctx, base, items, quests, neighbors, quantity, dailyDecor, ground, groundIds,
    groups: byId(shop.groups), products: group(shop.products, p => p.itemId), tv: group(loomix, t => t.id) };
  const furniture = decor('furniture', context);
  const appearance = decor('appearance', context);
  const market = (data['economy/market.json'] ?? []).map(row => {
    const { id, name, kind, category, image: ref, basePrice, qualityRank, quantityMax, stars = [], size = null, shiny = false } = entity(row);
    return { id, name, kind, category, icon: image(ref), basePrice, qualityRank, quantityMax, stars, size, shiny };
  });
  return { furniture, appearance, shop, consignmentCatalog: { dataRevision: revision, items: market }, ...supplemental(context, furniture, bazaar, loomix) };
}
