import { emitVersioned, finalizeVersioned, localVersion } from '../build-wiki-data.mjs';
import { buildSearchIndex } from '../wiki-search-index.mjs';
import { cropQuality } from '../../src/lib/catalog-quality.ts';
import { fieldGuides } from '../../src/lib/field-guides.ts';
import { check, sha } from './source.mjs';
import { catalog } from './catalog.mjs';
import { life } from './life.mjs';
import { world } from './world.mjs';

function indexed(rows, key) {
  const map = new Map(rows.map(row => [key(row), row]));
  check(map.size === rows.length && !map.has(undefined), '重复或缺失的主键');
  return map;
}
export function context(data, base, revision) {
  const indexes = new Map();
  const entries = indexed(data['collection/entries.json'], r => r.id);
  const records = indexed(data['collection/official.json'], r => `${r.category}:${r.entityId}`);
  for (const r of records.values()) check(entries.has(r.entryId), `图鉴条目缺失 ${r.entryId}`);
  return {
    data, base, revision,
    official: (category, id) => records.get(`${category}:${id}`),
    entity(row) {
      if (!row?.entity) return row;
      const { domain, id } = row.entity;
      if (!indexes.has(domain)) indexes.set(domain, indexed(data[`${domain}.json`], r => r.id));
      const target = indexes.get(domain).get(id);
      check(target, `引用的实体不存在 ${domain}/${id}`);
      return { ...target, ...row };
    },
    image(id) {
      const level = 'standard';
      if (!id) return '';
      const path = data['assets/images.json'].files[id]?.[level];
      check(/^[a-f0-9]\/[a-f0-9]{64}\.webp$/.test(path) && path[0] === id[0], `图片索引无效 ${id}`);
      return `/data/images/${level}/${path}`;
    },
  };
}

export function metrics(template, official) {
  const groups = Map.groupBy(official, r => ['plants','materials'].includes(r.category) ? 'codex' : r.category);
  check(groups.size === template.length, '未知图鉴分类');
  return template.map(({ aliases, ...group }) => {
    const rows = groups.get(group.key).toSorted((a,b) => a.entityId - b.entityId);
    const ids = rows.map(r => r.entityId);
    check(new Set(ids).size === ids.length, `手账编号冲突 ${group.key}`);
    const scores = Object.fromEntries(rows.filter(r => r.points).map(r => [r.entityId, r.points]));
    const result = { ...group, total: ids.length, ids: ids.join(','), scores: JSON.stringify(scores) };
    if (group.key === 'codex') result.aliases = JSON.stringify(ids.map(id => [String(id),'gathering',String(id)]));
    if (['crop-variants','flowers'].includes(group.key)) result.aliases = JSON.stringify(rows.map(r => [r.entityId,'codex',r.entryId]));
    return result;
  });
}

function home(ctx, model, game) {
  const { base, data, revision } = ctx;
  const { creatures, neighbors, furniture, appearance, gardening, cooking, events, achievements, world } = model;
  const metricsRows = metrics(base.home.homepageMetrics, data['collection/official.json']);
  const craftable = furniture.items.filter(row => row.craftable).length;
  const countsBy = (list, key) => Object.fromEntries(Object.entries(Object.groupBy(list, r => r[key])).map(([k,v]) => [k,v.length]));
  const counts = {
    appearance: appearance.items.length, outfitSets: appearance.sets.length, furniture: furniture.items.length,
    craftableFurniture: craftable, nonCraftableFurniture: furniture.items.length - craftable, furnitureSets: furniture.sets.length,
    gathering: gardening.gathering.length, materials: data['items/materials.json'].length, chains: gardening.chains.length,
    appearanceByCategory: countsBy(appearance.items, 'category'), furnitureByGroup: countsBy(furniture.items, 'group'),
    gatheringByCategory: countsBy(gardening.gathering, 'category'), creatures: creatures.length,
    creaturesWithIcon: creatures.filter(r=>r.icon).length, creaturesWithGallery: creatures.filter(r=>r.gallery?.length).length,
    recipes: cooking.recipes.length, recipesWithIcon: cooking.recipes.filter(r=>r.icon).length,
    neighbors: neighbors.length, neighborsWithPrefs: neighbors.filter(r=>r.hasGiftPreference).length,
    neighborsWithDecorImage: neighbors.filter(r=>r.decorImage).length, crops: gardening.crops.length, flowers: gardening.flowers.length,
    islands: world.islands.length, achievements: achievements.length, achievementTiers: achievements.reduce((n,r)=>n+r.tiers.length,0),
    activities: world.activities.length, codex: data['collection/entries.json'].length,
  };
  return { ...base.home, homepageMetrics: metricsRows, codexHubEntries: metricsRows,
    meta: { version: `${game.branch ?? game.version} · 数据集 ${revision}`, revision: game.revision, counts },
    updatedAt: events.updatedAt, activities: events.activities, milestones: events.milestones,
    birthdays: neighbors.flatMap(({ birthday, name, npcId, avatar }) => birthday ? [{ name, npcId, avatar, month: birthday.month, day: birthday.day }] : []),
  };
}
function directory(ctx, model) {
  const prices = indexed(ctx.data['economy/crop-prices.json'], r => r.seedId);
  const crops = model.gardening.crops.flatMap(crop => {
    const price = prices.get(crop.seedId);
    if (!price || !Number.isInteger(price.priceMin) || !Number.isInteger(price.priceMax)) return [];
    const variant = crop.variants.find(r => r.formCode === 'normal' && r.rankCode === 'normal');
    return [{ cropId: crop.seedId, name: crop.seedName.replace(/种子$/, ''), icon: variant?.icon ?? null,
      iconTier: variant && cropQuality(variant)?.tier, galaxyId: null, priceMin: price.priceMin, priceMax: price.priceMax }];
  });
  const items = [];
  const tabs = ctx.data['economy/shops.json'].tabs;
  for (const [itemId, rows] of Map.groupBy(model.shop.products, r => r.itemId)) {
    const { name, icon, quality } = rows[0];
    const rank = ['white', 'blue', 'purple', 'gold', 'prismatic'].indexOf(quality?.tier);
    const qualityRank = rank >= 0 ? rank : undefined;
    const amounts = rows.filter(r => r.shelf !== '备忘所需').flatMap(r => r.offers.map(o => o.price)).filter(p => p > 0);
    items.push({ itemId, name, icon, qualityRank, price: amounts.length ? Math.min(...amounts) : null,
      tabs: tabs.filter(tab => rows.some(row => row.shelfId === tab.id)).map(tab => tab.title) });
  }
  check(crops.length && items.length, '互助目录为空');
  return { version: 1, crops: { galaxies: [], crops, priceMin: 1, priceMax: 99 }, shop: { items: items.sort((a,b)=>a.itemId-b.itemId) } };
}

// 复用网站的展示规则和内置攻略。每次完全重建搜索、手账映射和详情分片。
export function project(entry, data) {
  const revision = entry.game.dataRevision;
  check(Number.isSafeInteger(revision) && revision > 0, '缺少数据修订');
  const local = localVersion();
  const read = name => JSON.parse(local.contents.get(name));
  const base = Object.fromEntries(Object.entries(local.files).map(([k,v]) => [k, Array.isArray(v) ? v.map(read) : read(v)]));
  // 已发布分片不可覆盖，旧客户端数据由新版页面在读取时补足路线。
  if (entry.sequence <= 11) {
    base.gardening.flowerRecipes = base.gardening.flowerRecipes.filter(group => group.species !== '矮牵牛');
  }
  const ctx = context(data, base, revision);
  ctx.schemaVersion = entry.schemaVersion;
  const { furniture, appearance, shop, consignmentCatalog, ...supplemental } = catalog(ctx);
  // 已发布的 data-8 及之前的分片不可重写。后续版本把成品和材料单价随索引一起发布。
  if (entry.sequence > 8) {
    furniture.prices = Object.fromEntries(data['economy/item-values.json'].map(row => [row.itemId, row.valueField14]));
  }
  const model = { ...life(ctx), furniture, appearance, shop, consignmentCatalog, ...supplemental };
  const topics = world(ctx, model);
  const inputs = new Map();
  for (const {slug,key} of fieldGuides) {
    check(topics[key], `缺少专题 ${key}`);
    inputs.set(`field/${slug}.json`, JSON.stringify(topics[key]));
    delete topics[key];
  }
  Object.assign(model, topics);
  model.home = home(ctx, model, entry.game);
  model.searchIndex = buildSearchIndex({ ...model, supplemental, shop: shop.products, avatar: id => model.neighbors.find(n => n.npcId === id)?.avatar });
  const { files, contents } = emitVersioned(model, inputs);
  finalizeVersioned(model, inputs, files, contents);
  check(Object.keys(local.files).every(k => files[k]) && Object.keys(local.files).length === Object.keys(files).length, '网站数据键不完整');
  const market = JSON.stringify(directory(ctx, model));
  const fileHashes = Object.fromEntries([...contents].map(([name, value]) => [name, sha(value)]));
  const marketHash = sha(market);
  const hash = sha(JSON.stringify([entry.id, files, fileHashes, marketHash])).slice(0,10);
  const manifest = { schemaVersion: 1, dataVersion: String(revision), hash, basePath: `/data/v/${hash}`, files, fileHashes,
    homeSeason: true, cookingSplitPrices: true, releaseSequence: entry.sequence, releaseBase: `/data/releases/${entry.sequence}`,
    planetSchema: entry.schemaVersion, sourceId: entry.sourceId, marketHash };
  return { manifest, contents, market };
}
