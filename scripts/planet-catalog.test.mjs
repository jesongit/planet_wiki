import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { catalog } from './planet/catalog.mjs';

function context(data, base = {}) {
  const domains = new Map(Object.entries(data).filter(([, rows]) => Array.isArray(rows)).map(([key, rows]) => [key, new Map(rows.map(row => [row.id, row]))]));
  const records = new Map((data['collection/official.json'] ?? []).map(row => [`${row.category}:${row.entityId}`, row]));
  return {
    data, base, revision: 120,
    entity: row => ({ ...domains.get(`${row.entity?.domain}.json`)?.get(row.entity?.id), ...row }),
    image: id => id && id !== 'blocked' ? `/r2/${id}` : '',
    official: (kind, id) => records.get(`${kind}:${id}`),
  };
}

test('当前数据控制增删改、套装成员、制作配方和收藏排序', () => {
  const data = {
    'items/furniture.json': [
      { id: 2, name: '桌', tag2: '起居,桌', image: 'blocked', qualityRank: 0 },
      { id: 1, name: '新椅', image: 'chair', largeImage: 'large', setId: 4, tag2: '起居,椅', cardId: 81, cardName: '做椅子', craftable: true,
        materials: [{ itemId: 9, quantity: 2 }], cardQuestSources: [{ taskId: 10, quantity: 1 }], neighborSources: [{ npcId: 8, sourceText: '甲赠礼获得' }], obtain: '甲赠礼获得', materialTags: ['纸制'] },
    ],
    'items/furniture-sets.json': [{ id: 4, name: '新套装', memberIds: [1, 3] }],
    'items/materials.json': [{ id: 9, name: '木头', image: 'wood' }],
    'items/design-card-icons.json': [{ id: 81, image: 'card' }],
    'characters/neighbors.json': [{ id: 8, name: '甲' }],
    'activities/quests.json': [{ id: 10, title: '造物' }],
    'collection/official.json': [{ category: 'furniture', entityId: 1, entryId: 22, points: 0 }],
    'items/appearance.json': [{ id: 6, name: '卷发', tag2: '发型', appearanceDetails: { styleTags: ['浪漫'] } }],
  };
  const base = { furnitureChunks: [[{ id: 1, name: '旧椅', status: '未核实' }], [{ id: 3, name: '删除' }, { id: 2, name: '桌', cardId: 82, source: '旧', icon: '旧' }]] };
  const before = structuredClone({ data, base });
  const result = catalog(context(data, base));
  const [chair, table] = result.furniture.items;
  assert.deepEqual(result.furniture.items.map(i => i.id), [1, 2]);
  assert.equal(chair.codexFacts.points, 0);
  assert.equal(chair.iconBig, '/r2/large');
  assert.equal(chair.matsText, '木头 ×2');
  assert.equal(chair.filterValues.material, '纸质');
  assert.deepEqual(chair.acquire, ['任务 · 造物', '甲赠礼']);
  assert.equal(table.icon, '');
  assert.equal(table.cardId, null);
  assert.equal(table.source, '');
  assert.deepEqual(result.furniture.sets[0].members.map(m => m.name), ['新椅']);
  assert.equal(result['design-cards'][0].icon, '/r2/card');
  assert.equal(result.appearance.items[0].catalogCategory, '头发');
  assert.equal(result.appearance.items[0].propertyTags[0].tone, 'tag-green');
  assert.deepEqual({ data, base }, before);
});

test('报价按行 ID 连接，按物品和货架合并，保留所有条件及最低非零价格', () => {
  const result = catalog(context({
    'items/appearance.json': [{ id: 9, name: '帽 子', qualityRank: 0 }],
    'activities/quests.json': [{ id: 45, title: '解锁' }],
    'economy/shops.json': {
      tabs: [{ id: 3, title: '服饰' }, { id: 1, title: '杂货' }], groups: [{ id: 1, tabId: 3 }, { id: 2, tabId: 1 }],
      offers: [1, 2, 3, 4].map(id => ({ id, groupId: id === 4 ? 2 : 1, itemId: 9 })),
    },
    'economy/shop-details.json': {
      groups: [{ id: 1, pages: [{ id: 7, refresh: 'STORE_PAGE_DAILY_REFRESH' }] }],
      offers: [{ id: 3, rawField10: 10 }, { id: 2, rawField10: 20, conditions: [{ trackerId: 67, parameterRaw: '67,1' }] }, { id: 4, rawField10: 50 }, { id: 1, rawField10: 0 }],
      trackers: [{ id: 67, counterType: 'taskStage', taskId: 45, goals: [1, 2] }],
    },
  }, { shop: { products: [{ itemId: 9, shelfId: 3, price: 1 }, { itemId: 8 }] } }));
  const [first, second] = result.shop.products;
  assert.deepEqual(result.shop.products.map(p => p.price), [50, 10]);
  assert.deepEqual(second.rowIds, [1, 2, 3]);
  assert.equal(first.offers[0].daily, false);
  assert.equal(second.offers[1].conditions[0].goalIndex, 1);
  assert.equal(second.offers[1].conditions[0].tasks[0].title, '解锁');
  assert.equal(second.quality.tier, 'white');
  assert.equal(second.href, `/appearance/?q=${encodeURIComponent('帽 子')}`);
  assert.deepEqual(result.appearance.items[0].codexFacts, undefined);
  assert.equal(result.appearance.items[0].daily, true);
});

test('街市、电视购物、寄售和补充图鉴使用各自的 ID，旧来源随报价移除', () => {
  const entity = { domain: 'items/actions', id: 11 };
  const data = {
    'items/actions.json': [{ id: 11, name: '挥手', image: 'wave' }, { id: 12, name: '跳' }],
    'items/gift-boxes.json': [{ id: 8, name: '新礼包', rewards: [{ itemId: 11, quantity: 2 }] }],
    'items/ground-designs.json': [{ id: 'print-8', category: '印花', name: '花', planting: '不能种植' }],
    'economy/bazaar.json': [{ id: 89, itemId: 11, action: true, entity, rank: 3, price: 5 }],
    'economy/tv-shopping.json': ['二', '一', '三'].map(channel => ({ itemId: 11, channel, category: '好物', entity, rank: 1, price: 20 })),
    'economy/market.json': [{ id: 11, entity, name: '新名', kind: 'item', basePrice: 0, quantityMax: 9, qualityRank: 0 }],
    'characters/neighbors.json': [{ id: 1, name: '甲' }],
    'activities/souvenirs.json': { season: '春', currency: { id: 5, name: '币' } },
    'activities/souvenir-rewards.json': { rewards: [{ itemId: 12, npcId: 1, cost: 2, currencyId: 5 }] },
  };
  const base = {
    'loomix-shopping': ['一', '二'].map(channel => ({ id: 11, category: '好物', channel, anchors: [channel], price: 10 })),
    actions: [{ id: 12, name: '跳', sources: [{ text: '旧', href: '/bazaar-shop/#bazaar-12' }] }],
    consignmentCatalog: { items: [{ id: 11, basePrice: 42, stars: [1] }, { id: 88 }] },
  };
  const result = catalog(context(data, base));
  assert.equal(result['bazaar-shop'][0].offerId, 89);
  assert.equal(result['bazaar-shop'][0].relatedHref, '/actions/#action-11');
  assert.deepEqual(result.actions[0].sources.map(s => s.href), ['/bazaar-shop/#bazaar-11', '/gift-boxes/#catalog-8']);
  assert.deepEqual(result.actions[1].sources, [{ text: '春·甲纪念礼（2 个币）', href: '/world/#season' }]);
  assert.deepEqual(result['loomix-shopping'].map(t => t.anchor), ['二', '一', 'tv-三-好物-11']);
  assert.equal(result['loomix-shopping'][0].price, 20);
  assert.equal(result['ground-designs'][0].planting, undefined);
  assert.deepEqual(result['gift-boxes'][0].rewards, [{ id: 11, name: '挥手', qty: 2, icon: '/r2/wave' }]);
  assert.deepEqual(result.consignmentCatalog, { dataRevision: 120, items: [{ id: 11, name: '新名', icon: '/r2/wave', category: undefined, kind: 'item', qualityRank: 0, basePrice: 0, quantityMax: 9, stars: [], size: null, shiny: false }] });
});

const sample = new URL('../../planet-data/work/site-120.json', import.meta.url);
const manifest = new URL('../dist-h5/data/manifest.json', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
test('可选本地 1.2.0 全量关联校验', { skip: !existsSync(sample) || !existsSync(manifest) }, () => {
  const data = read(sample);
  const { files, basePath } = read(manifest);
  const load = name => read(new URL(`../dist-h5${basePath}/${name}`, import.meta.url));
  const keys = ['furnitureChunks', 'appearanceChunks', 'furnitureSets', 'appearanceSets', 'actions', 'gift-boxes', 'ground-designs', 'loomix-shopping'];
  const base = Object.fromEntries(keys.map(key => [key, Array.isArray(files[key]) ? files[key].map(load) : load(files[key])]));
  const result = catalog(context(data, base));
  for (const kind of ['furniture', 'appearance']) {
    const { items, sets } = result[kind];
    assert.equal(items.length, data[`items/${kind}.json`].length);
    assert.equal(items.filter(i => i.inHomepageCodex).length, data['collection/official.json'].filter(i => i.category === kind).length);
    assert.deepEqual(sets.map(s => s.members.map(m => m.id)), data[`items/${kind}-sets.json`].map(s => s.memberIds));
    assert.ok(items.every((item, index) => item.catalogRank === index && item.name));
  }
  const offers = result.shop.products.flatMap(p => p.offers);
  assert.deepEqual(offers.map(o => o.rowId).sort(), data['economy/shops.json'].offers.map(o => o.id).sort());
  assert.equal(offers.flatMap(o => o.conditions).length, data['economy/shop-details.json'].offers.flatMap(o => o.conditions).length);
  assert.equal(result.consignmentCatalog.items.length, data['economy/market.json'].length);
  assert.ok(result.consignmentCatalog.items.every(i => i.name && i.icon));
  for (const kind of ['actions', 'gift-boxes', 'entertainment', 'planet-decorations', 'avatars', 'titles', 'building-blueprints', 'ground-designs']) {
    assert.deepEqual(result[kind].map(i => i.id), data[`items/${kind}.json`].map(i => i.id));
  }
  for (const [kind, source] of [['bazaar-shop', 'economy/bazaar'], ['loomix-shopping', 'economy/tv-shopping'], ['design-cards', 'items/design-card-icons']]) {
    assert.equal(result[kind].length, data[`${source}.json`].length);
    assert.ok(result[kind].every(i => i.name && i.anchor));
    assert.equal(new Set(result[kind].map(i => i.anchor)).size, result[kind].length);
  }
  assert.ok(result.furniture.items.flatMap(i => i.mats).every(m => m.name !== String(m.id)));
  assert.ok(result['gift-boxes'].flatMap(i => i.rewards).every(m => m.name !== String(m.id)));
  assert.doesNotMatch(JSON.stringify(result), /assets\/standalone|data_src\/raw/);
});
