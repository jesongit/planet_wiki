import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { world } from './planet/world.mjs';

function fixture() {
  const base = {
    world: { islands: [{ id: 4, name: '旧岛' }] }, starseaTravel: { islands: [] },
    achievements: [{ id: 1, desc: '钓鱼', tracker: { goals: [1] }, tiers: [{ tier: 1, target: 1, rawRewardValue: 99 }] }, { id: 2 }],
    events: { activities: [{ id: 'web' }], milestones: [] }, fieldCodes: { offers: [] },
    decoration: { plans: [{ id: 4, kind: 'habitat', requirements: [] }], items: { 90: { id: 90 } }, candidates: { desk: [90] } },
    furnitureChunks: [[{ id: 90 }]], fieldLuca: { levels: [] }, fieldHomes: { currency: '碎钱', notes: [] },
    fieldFriends: { notes: [] }, fieldSeason: { calendar: [] }, fieldSouvenirs: { routes: [], exchanges: [], notes: [] },
    fieldEconomy: { currencies: [], wardrobe: { items: [] } }, fieldVoyage: { pools: [] }, fieldHair: { modes: [], notes: [] },
    fieldCooking: { stages: [], notes: [] }, fieldUses: { items: {} },
  };
  const data = {
    'activities/achievements.json': [{ id: 1, name: '鱼', description: '钓鱼', tiers: [{ tier: 1, target: 5 }] }, { id: 3, tiers: [] }],
    'activities/events.json': [{ id: 7, description: '新活动', images: ['ok', 'bad'] }],
    'activities/season.json': { name: '春', chapters: [{ id: 100102, taskIds: [1000040, 3], cardImage: 'ok' }] },
    'activities/quests.json': [{ id: 1000040, title: ' 找小白 ' }],
    'activities/souvenirs.json': { season: '春', currency: { id: 1, name: '花' }, bell: { id: 2 }, routes: [{ npcId: 12, name: '小白', rewardIds: [1, 2] }], exchangeIds: [] },
    'activities/souvenir-rewards.json': { rewards: [{ id: 1, currencyId: 1, npcId: 12, level: 1, itemId: 5, quantity: 3, cost: 4 }, { id: 2, currencyId: 1, npcId: 13, cost: 100 }], exchanges: [] },
    'world/islands.json': [{ id: 8, name: '新岛', theme: '虫', region: 'NPC', levelWeights: [{ level: 0, weight: 100 }], creatureIds: [5], resources: [{ field: 26, itemId: 5, name: '旧名' }] }],
    'world/travel.json': { landingCost: { quantity: 2 } }, 'world/regions.json': { regions: [{ id: 'r', name: '区', background: { image: 'ok' }, islands: [{ islandId: 8, x: 0, y: 0, image: 'ok' }, { islandId: 4, x: 1, y: 1, image: 'ok' }] }] },
    'world/calendar.json': [{ seasonEnum: 1, start: '2028-02-28 00:00:00', end: '2028-02-29 23:59:59' }],
    'world/home-levels.json': [{ level: 3, costs: [{ itemId: 200002, quantity: 4 }] }, { level: 4, testLabel: true }],
    'world/homes.json': { criteria: [] }, 'world/luca.json': { levels: [] }, 'world/luca-levels.json': { levels: [] },
    'creatures/species.json': [{ id: 5, name: '新鱼', season: '春季、夏季', category: '河鱼' }],
    'characters/letters.json': [], 'characters/neighbors.json': [], 'collection/rewards.json': { score: [], count: [], season: [] },
    'items/materials.json': [], 'items/currencies.json': [], 'items/appearance.json': [], 'items/furniture.json': [], 'items/hair.json': { modes: [] },
    'economy/voyage.json': { pools: [] }, 'economy/voyage-offers.json': { offers: [], pools: [] },
    'economy/market.json': [], 'economy/wardrobe.json': [], 'economy/tv-shopping.json': [],
    'cooking/prices.json': { proficiencyBonuses: [0, 1000] }, 'cooking/ingredients.json': [{ condition: '鱼', itemIds: [5] }],
    'cooking/recipes.json': [{ id: 1, productId: 2, name: '烤鱼', tags: ['烧烤'], ingredients: [{ condition: '鱼', slot: 1, quantity: 2, label: '鱼' }] }],
  };
  const model = { creatures: data['creatures/species.json'], neighbors: [], shop: { products: [] }, furniture: { items: [] }, appearance: { items: [] },
    gardening: { crops: [], flowers: [], gathering: [], chains: [] }, cooking: { recipes: [] }, 'design-cards': [], 'loomix-shopping': [] };
  const ctx = { base, data, revision: 77, entity: row => row, official: () => undefined, image: hash => hash === 'ok' ? '/ok' : '' };
  return { ctx, model };
}

test('世界按当前 ID 重建，删除旧岛、失效地图点及旧成就奖励，保留独立公告', () => {
  const { ctx, model } = fixture();
  const before = structuredClone([ctx.base, ctx.data, model]);
  const result = world(ctx, model);
  assert.deepEqual([ctx.base, ctx.data, model], before);
  assert.deepEqual(result.world.islands.map(i => i.id), [8]);
  assert.deepEqual(result.starseaTravel.maps[0].points.map(i => i.name), ['新岛']);
  assert.equal(result.starseaTravel.islands[0].resources.creatures[0].name, '新鱼');
  assert.equal(result.starseaTravel.islands[0].region, '友邻相关');
  assert.deepEqual(result.world.activities[0].images, [{ url: '/ok' }]);
  assert.deepEqual(result.achievements.map(a => a.id), [1, 3]);
  assert.deepEqual(result.achievements[0].tracker.goals, [5]);
  assert.equal(result.achievements[0].tiers[0].rawRewardValue, undefined);
  assert.deepEqual(result.events, ctx.base.events);
  assert.deepEqual(result.decoration.candidates.desk, []);
  assert.equal(result.decoration.plans[0].kind, 'habitat');
  ctx.data['world/islands.json'] = [];
  assert.deepEqual(world(ctx, model).starseaTravel.maps, []);
});

test('纪念礼仅关联同季、同友邻和已确认任务，清空任务不恢复旧路线', () => {
  const { ctx, model } = fixture();
  const { season } = world(ctx, model).world;
  assert.equal(season.souvenirs.totalCost, 4);
  assert.equal(season.chapters[0].souvenir.npcId, 12);
  assert.deepEqual(season.chapters[0].questTitles, [{ id: 1000040, title: '找小白' }]);
  ctx.data['activities/quests.json'] = [];
  assert.equal(world(ctx, model).world.season.chapters[0].souvenir, undefined);
  ctx.data['activities/season.json'].name = '夏';
  assert.equal(world(ctx, model).world.season.souvenirs, undefined);
});

test('专题重算跨日季节、离季、费用与配方反查，空列表清除旧引用', () => {
  const { ctx, model } = fixture();
  const result = world(ctx, model);
  assert.equal(result.fieldSeason.calendar[0].endExclusive, '2028-03-01T00:00:00+08:00');
  assert.deepEqual(result.fieldSeason.leaving.夏季, [5]);
  assert.deepEqual(result.fieldSeason.leaving.春季, []);
  assert.equal(result.fieldHomes.totalCost, 4);
  assert.equal(result.fieldUses.dataRevision, 77);
  assert.equal(result.fieldCooking.stages[1].bonusPercent, 10);
  assert.deepEqual(result.fieldUses.items[5].recipes[1], [1]);
  ctx.data['cooking/ingredients.json'] = [];
  assert.deepEqual(world(ctx, model).fieldUses.items, {});
});

const sample = new URL('../../planet-data/work/site-120.json', import.meta.url);
const manifest = new URL('../dist-h5/data/manifest.json', import.meta.url);
const read = url => JSON.parse(readFileSync(url, 'utf8'));
test('本地 1.2.0 全量样本与网站专题结构及交叉引用', { skip: !existsSync(sample) || !existsSync(manifest) }, () => {
  const data = read(sample), { files, basePath } = read(manifest);
  const load = file => read(new URL(`../dist-h5${basePath}/${file}`, import.meta.url));
  const base = Object.fromEntries(Object.entries(files).map(([key, file]) => [key, Array.isArray(file) ? file.map(load) : load(file)]));
  const model = { ...base, furniture: { items: base.furnitureChunks.flat() }, appearance: { items: base.appearanceChunks.flat() } };
  const entity = row => row.entity ? { ...data[`${row.entity.domain}.json`].find(r => r.id === row.entity.id), ...row } : row;
  const official = (category, id) => data['collection/official.json'].find(r => r.category === category && r.entityId === id);
  const result = world({ base, data, entity, official, image: hash => hash ? `/img/${hash}` : '', revision: 1807739 }, model);
  assert.deepEqual(Object.keys(result).sort(), Object.keys(files).filter(k => /^(field|world$|starseaTravel$|achievements$|events$|decoration$)/.test(k)).sort());
  assert.equal(result.world.islands.length, 85);
  assert.equal(result.starseaTravel.maps.length, 3);
  assert.equal(result.starseaTravel.seeds.length, 27);
  assert.equal(result.world.activities.length, 17);
  assert.equal(result.achievements.length, 79);
  assert.equal(result.decoration.plans.length, 57);
  assert.equal(result.fieldSouvenirs.totalCost, 342);
  assert.equal(result.fieldHomes.totalCost, 106200);
  assert.equal(Object.keys(result.fieldUses.items).length, 519);
  assert.equal(result.fieldFriends.residents.length, 17);
  assert.equal(result.fieldSeason.creatures.length, 317);
  assert.equal(result.fieldVoyage.pools.length, 11);
  assert.deepEqual(result.fieldVoyage.pools.map(p => p.setCost), base.fieldVoyage.pools.map(p => p.setCost));
  assert.deepEqual(result.fieldSeason.leaving, base.fieldSeason.leaving);
  assert.ok(result.world.islands.every(i => i.creatures.every(c => c.name)));
  assert.ok(result.starseaTravel.maps.every(m => m.points.every(p => p.icon.startsWith('/img/'))));
});
