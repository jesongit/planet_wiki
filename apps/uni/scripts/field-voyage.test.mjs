import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { exchangePlan, markedMembers, setMembers } from '../src/pages/field/lib/voyage.ts';
import { perPage, regionName, searchIslets } from '../src/pages/field/lib/islets.ts';

const load = name => JSON.parse(readFileSync(new URL(`../../../public/data/${name}.json`, import.meta.url), 'utf8'));
const { pools } = load('field/voyage');
const { islands, landing } = load('field/islets');
const source = path => readFileSync(new URL(`../src/${path}.vue`, import.meta.url), 'utf8');

test('旅行列表复用图鉴生物和资源，排除参考图独有种子，85 个星屿均可按 ID 返回', async () => {
  await import('../../../scripts/build-wiki-data.mjs');
  const { buildVersionedModel } = await import('../../../scripts/wiki-data-model.mjs');
  const { starseaTravel, world } = buildVersionedModel(load('starsea-map'));
  const { starseaIslandHref } = await import('../../../src/lib/starsea-travel.ts');
  const { resolveLegacyPath, toLegacyUrl } = await import('../src/shared/routes.ts');
  assert.deepEqual(starseaTravel.landing, landing);
  assert.equal(starseaTravel.islands.length, islands.length);
  const names = rows => rows.map(item => item.name).sort();
  for (const { id, resources, islet } of starseaTravel.islands) {
    const [item] = searchIslets(islands, '', '#' + id);
    assert.deepEqual(islet.weights, item.weights);
    assert.deepEqual(names(resources?.creatures ?? []), names(item.creatures));
    const projected = ['flowers', 'plants', 'other'].flatMap(key => resources?.[key] ?? []);
    assert.deepEqual(names(projected.filter(row => !row.referenceOnly)), names(item.resources));
    for (const href of [starseaIslandHref(id), '/guides/islets/?id=' + id]) assert.equal(toLegacyUrl(resolveLegacyPath(href)), href);
  }
  const gifts = load('field/souvenirs');
  const chapters = world.season.chapters.filter(chapter => chapter.souvenir);
  assert.deepEqual(chapters.map(row => [row.id, row.souvenir.npcId]), [[100102, 12], [100201, 1019], [100202, 1008]]);
  assert.equal(world.season.souvenirs.totalCost, gifts.totalCost);
  for (const { souvenir, questTitles } of chapters) {
    const route = gifts.routes.find(row => row.npcId === souvenir.npcId);
    assert.ok(questTitles.some(task => task.title.includes(route.name)));
    assert.equal(souvenir.levelCount, route.levels.length);
    assert.equal(souvenir.totalCost, route.totalCost);
  }
  assert.ok(source('pages/world/index').includes("'/guides/souvenirs/?id=' + chapter.souvenir.npcId"));
});

test('套装列表和详情按兑换池直达，手账状态不进入分享', async () => {
  const { resolveLegacyPath, toLegacyUrl } = await import('../src/shared/routes.ts');
  const catalog = source('components/CatalogSets');
  for (const item of ['entry', 'set']) assert.ok(catalog.includes(`'/guides/voyage/?pool=' + ${item}.exchangePoolId`));
  assert.doesNotMatch(catalog, /fieldVoyage|pages\/field\//);
  for (const { poolId, kind, setId } of pools) {
    for (const href of [`/guides/voyage/?pool=${poolId}`, `/${kind}/sets/${setId}/`]) assert.equal(toLegacyUrl(resolveLegacyPath(href)), href);
  }
  const page = source('pages/field/voyage');
  assert.match(page, /query: \{ pool: pool\.value\?\.poolId \}/);
  assert.ok(page.includes("'/' + pool.kind + '/sets/' + pool.setId + '/'"));
});

test('正式成员按图鉴 ID 补齐，工具等其他兑换物只计入整池', () => {
  const sets = { appearance: load('appearance').sets, furniture: load('furniture').sets };
  assert.equal(pools.length, 11);
  assert.equal(new Set(pools.map(pool => pool.poolId)).size, pools.length);
  assert.equal(pools.flatMap(pool => pool.offers).length, 174);
  assert.equal(pools.flatMap(setMembers).length, 131);
  for (const pool of pools) {
    const set = sets[pool.kind].find(entry => entry.id === pool.setId);
    assert.equal(set.name, pool.name);
    const empty = exchangePlan(pool, new Set());
    const ids = set.members.map(member => member.id);
    assert.deepEqual(empty.members.map(item => item.memberId).sort(), ids.sort());
    assert.equal(empty.cost, pool.setCost);
    assert.equal(empty.cost + empty.other.reduce((sum, item) => sum + item.price, 0), pool.poolCost);
    const full = exchangePlan(pool, new Set(ids));
    assert.equal(full.count, 0);
    assert.equal(full.cost, 0);
  }
});

test('寻梦星河的发型解锁物与手账成员正确映射，手动勾选与已标记项可合并', () => {
  const pool = pools.find(entry => entry.name === '寻梦星河');
  assert.equal(pool.poolCost, 1435);
  assert.equal(pool.setCost, 1320);
  assert.equal(pool.offers.find(item => item.itemId === 1160594).memberId, 60594);
  const marked = markedMembers(pool, (kind, id) => kind === 'appearance' && id === 60594);
  assert.deepEqual(marked, [60594]);
  const selected = new Set([60598, ...marked]);
  const { count, cost } = exchangePlan(pool, selected);
  assert.equal(count, 8);
  assert.equal(cost, 880);
  assert.equal(exchangePlan(pool, new Set([1160594, 200021])).cost, 1320);
  assert.equal(pools.flatMap(entry => markedMembers(entry, () => true)).length, 77);
  const untracked = pools.find(entry => !setMembers(entry)[0].tracked);
  assert.deepEqual(markedMembers(untracked, () => assert.fail('不得查询未覆盖的手账成员')), []);
  const member = setMembers(untracked)[0];
  assert.equal(exchangePlan(untracked, new Set([member.memberId])).cost, untracked.setCost - member.price);
});

test('星屿按编号精确检索，地区和生物、资源名称可组合查询', () => {
  assert.equal(islands.length, 85);
  assert.equal(searchIslets(islands, '', '   ').length, 85);
  assert.equal(searchIslets(islands, '禾夏', '').length, 37);
  assert.equal(regionName('NPC'), '友邻邂逅');
  assert.equal(searchIslets(islands, '', '友邻邂逅').length, 9);
  assert.deepEqual(searchIslets(islands, '禾夏', '小湖  太阳鱼 黄小丽花').map(i => i.id), [3]);
  assert.deepEqual(searchIslets(islands, '塔法', '小湖屿 #3'), []);
  assert.deepEqual(searchIslets(islands, '', '#3').map(i => i.id), [3]);
  assert.deepEqual(Array.from({ length: Math.ceil(islands.length / perPage) }, (_, i) =>
    islands.slice(i * perPage, (i + 1) * perPage)).flat(), islands);
});

test('保留特殊分档原始权重及未知资料，关联生物均有详情', () => {
  assert.deepEqual(landing, { itemId: 30200, name: '星锚', quantity: 1 });
  assert.deepEqual(islands.find(item => item.id === 33).weights, [100, 35, 10]);
  assert.deepEqual(islands.find(item => item.id === 124).weights, [55, 35, 8, 2]);
  assert.equal(islands.filter(item => !item.creatures.length && !item.resources.length).length, 42);
  const ids = new Set(load('creatures').map(item => item.id));
  for (const item of islands.flatMap(island => island.creatures)) assert.ok(ids.has(item.id));
});
