import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { parse } from 'vue/compiler-sfc';
import { filterCreatures, sortCreatures } from '../src/shared/creatures.ts';
import * as seasonTools from '../src/shared/catalog-season.ts';
import { activeSeason, seasonCountdown, seasonList, seasons, filterSeason } from '../src/pages/field/lib/season.ts';
import { findItems, linkedUses } from '../src/pages/field/lib/uses.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const load = name => JSON.parse(read(`../../../public/data/field/${name}.json`));
const ecology = load('season');
const uses = load('uses');
const empty = { missing: false, leaving: false, cat: '', weather: '', period: '' };

test('生态季只在已知时间内生效，按 UTC+8 半开区间切换', () => {
  const { calendar } = ecology;
  assert.equal(calendar.length, 5);
  for (const [index, row] of calendar.entries()) {
    const from = Date.parse(row.start);
    const until = Date.parse(row.endExclusive);
    assert.equal(activeSeason(calendar, from - 1), calendar[index - 1]);
    assert.equal(activeSeason(calendar, from), row);
    assert.equal(activeSeason(calendar, until - 1), row);
    assert.equal(activeSeason(calendar, until), calendar[index + 1]);
  }
  assert.equal(activeSeason(calendar, Date.parse('2027-02-24T22:00:00Z')).season, '春季');
  assert.equal(activeSeason(calendar, Date.parse('2026-12-31T23:59:00-08:00')).season, '冬季');
  assert.equal(seasonCountdown('2027-02-25T06:00:00+08:00', Date.parse('2027-02-25T05:59:59+08:00')), '0 小时 1 分钟');
  assert.deepEqual(seasonList(ecology, '', true, () => false), []);
});

test('常规与沐雪星屿分开，换季差集按 ID 计算，手账标记只影响个人缺口', () => {
  for (const [index, season] of seasons.entries()) {
    const full = seasonList(ecology, season, true, () => false);
    const regular = seasonList(ecology, season, false, () => false);
    const following = new Set(seasonList(ecology, seasons[(index + 1) % 4], true, () => false).map(row => row.id));
    assert.equal(full.length, [282, 257, 210, 266][index]);
    assert.equal(regular.length, [235, 209, 163, 219][index]);
    assert.deepEqual(full.filter(row => row.leaving).map(row => row.id), full.filter(row => !following.has(row.id)).map(row => row.id));
    assert.equal(regular.filter(row => row.leaving).length, [26, 46, 0, 34][index]);
    assert.equal(full.filter(row => row.leaving).length, [26, 47, 0, 34][index]);
  }
  const marked = ecology.leaving['冬季'][0];
  const winter = seasonList(ecology, '冬季', false, id => id === marked);
  const urgent = filterSeason(winter, { ...empty, leaving: true, missing: true });
  assert.equal(urgent.length, 33);
  assert.ok(!urgent.some(row => row.id === marked));
});

test('昼夜兼容全天，雨雪限定不纳入任意天气，分类可叠加', () => {
  const winter = seasonList(ecology, '冬季', true, () => false);
  assert.equal(filterSeason(winter, { ...empty, weather: '雨天' }).length, 11);
  assert.equal(filterSeason(winter, { ...empty, weather: '雪天' }).length, 10);
  for (const period of ['白天', '夜晚']) {
    const fish = filterSeason(winter, { ...empty, period, cat: '河鱼' });
    assert.ok(fish.some(row => row.id === 41001));
    assert.ok(fish.every(row => row.cat === '河鱼' && [period, '全天'].includes(row.time)));
  }
});

test('按物品去重菜谱并保留各槽和正确锚点，固定食材和可选食材可区分', () => {
  assert.deepEqual(findItems(uses, '三色锦鲤'), findItems(uses, ' #41001 '));
  const koi = linkedUses(uses, '41001');
  assert.equal(koi.recipes.length, 19);
  assert.equal(koi.slotCount, 21);
  const soup = koi.recipes.find(row => row.key === '2110027');
  assert.equal(soup.href, '/cooking/#recipe-2110027');
  assert.deepEqual(soup.slots.map(slot => [slot.number, slot.fixed, slot.qty]), [[1, false, 1], [2, false, 1]]);
  const wood = linkedUses(uses, '30104');
  assert.equal(wood.furniture.length, 99);
  assert.equal(wood.outside, 11);
  assert.equal(wood.furniture.find(row => row.href === '/furniture/#item-1411').qty, 10);
  assert.equal(linkedUses(uses, '30032').status, '未核实');
});

test('搜索与深链一致排除两种食材，所有有效关系可达，失效关系不可跳转', () => {
  for (const id of ['48004', '48005', 'toString', '__proto__', '1e5', '']) assert.equal(linkedUses(uses, id), undefined);
  const choices = findItems(uses, '');
  assert.equal(choices.length, 517);
  assert.equal(choices.filter(item => item.status === '候选').length, 16);
  const results = choices.map(row => linkedUses(uses, row.id));
  assert.equal(results.flatMap(row => row.furniture).length, 603);
  assert.equal(results.flatMap(row => row.recipes).length, 9066);
  assert.equal(results.reduce((sum, row) => sum + row.slotCount, 0), 9932);
  assert.ok(results.some(row => row.recipes.some(recipe => recipe.slots.some(slot => slot.fixed))));
  const broken = { items: uses.items, recipes: {}, furniture: { 1411: { href: '/cooking/' } } };
  assert.deepEqual(linkedUses(broken, '30104').furniture, []);
  assert.deepEqual(linkedUses(broken, '41001').recipes, []);
});

test('动物入口和旧 now 链接不再按系统月份或设备时段推断出没', () => {
  const page = read('../src/pages/creatures/index.vue');
  assert.match(page, /loadVersionedData<SeasonData>\('fieldSeason'\)/);
  assert.doesNotMatch(page, /\/guides\/season\//);
  assert.match(page, /旧链接仅筛选未标记/);
  assert.doesNotMatch(page + read('../src/shared/home.ts'), /gameClock\(/);
  const detail = read('../src/pages/creatures/detail.vue');
  assert.ok(detail.includes('/guides/economy/?id=${animal.id}'));
  assert.match(detail, /v-if="animal\.hasAppraisal"[^>]*\/guides\/appraisal\/\?item=\$\{animal\.id\}/);
  assert.match(detail, /<ItemUsesButton :id="animal\.id" @open="useId = \$event"/);
  assert.match(detail, /<ItemUsesDialog v-if="useId" :id="useId" @close="useId = 0"/);
});

test('交易工具保留唯一标题和图鉴入口，旧来信链接只转跳，原页不依赖专题分包', () => {
  const template = parse(read('../src/pages/field/economy.vue')).descriptor.template.content;
  assert.equal(template.match(/class="fg-title"/g)?.length, 1);
  const header = template.split('</view>')[0];
  assert.match(header, /class="fg-pills"/);
  for (const path of ['shop', 'creatures']) assert.ok(header.includes(`href="/${path}/"`));
  const legacy = read('../src/pages/field/friends.vue');
  assert.match(legacy, /window\.location\.replace/);
  assert.match(legacy, /uni\.redirectTo/);
  assert.match(legacy, /<WikiLink [^>]*:href="destination\.web"/);
  assert.doesNotMatch(legacy, /fg-title|fieldFriends|loadVersionedData/);
  for (const section of ['creatures', 'neighbors']) for (const page of ['index', 'detail']) {
    const body = read(`../src/pages/${section}/${page}.vue`);
    assert.doesNotMatch(body, /from ['"][^'"]*\/field\//);
    if (section !== 'creatures' || page !== 'index') assert.doesNotMatch(body, /loadVersionedData[^\n]+['"]field[A-Z]/);
  }
});

test('原图鉴按需读换季与动物索引，换季与手账、旧链接和其他筛选可叠加', async () => {
  const page = parse(read('../src/pages/creatures/index.vue')).descriptor.scriptSetup.content;
  const source = stripTypeScriptTypes(page.replace(/^import [^;]+;/gm, ''));
  const { calendar } = ecology;
  const leaving = Object.fromEntries(seasons.map(s => [s, seasonList(ecology, s, false, () => false).filter(a => a.leaving).map(a => a.id)]));
  async function open(query) {
    const marked = reactive(new Set());
    const noop = () => {};
    const deps = {
      computed, reactive, ref, shallowRef, watch, filterCreatures, sortCreatures, ...seasonTools, catalogPageSize: 20, setTimeout: noop, clearTimeout: noop,
      onLoad: fn => fn(query), pageOptions: q => q, uni: { getSystemInfoSync: () => ({ windowWidth: 375 }) },
      onShow: noop, onHide: noop, onUnload: noop, onShareTimeline: noop, onShareAppMessage: noop,
      useCatalogDialog: () => ({ detailId: ref(0) }), useCatalogFeed: () => ({}), isCollected: (_, id) => marked.has(id),
      loadListData: key => { assert.equal(key, 'creatures'); return Promise.resolve(ecology.creatures); },
      loadVersionedData: key => { assert.equal(key, 'fieldSeason'); return Promise.resolve(ecology); },
    };
    const state = Function(...Object.keys(deps), source + '\nreturn { visible, now, selectFilter, resetFilters, chooseSeason, legacyNow, shareOptions };')(...Object.values(deps));
    await Promise.resolve();
    return { ...state, marked };
  }
  const list = await open({ leaving: '1', missing: '1' });
  for (const row of calendar) {
    list.now.value = Date.parse(row.start);
    assert.deepEqual(list.visible.value.map(a => a.id), leaving[row.season]);
  }
  list.now.value = Date.parse('2027-02-25T05:59:59+08:00');
  list.marked.add(leaving['冬季'][0]);
  assert.equal(list.visible.value.length, 33);
  list.now.value += 1000;
  assert.equal(list.visible.value.length, 26);
  list.selectFilter({ category: '河鱼' });
  assert.deepEqual(list.visible.value, ecology.creatures.filter(a => leaving['春季'].includes(a.id) && a.cat === '河鱼'));
  list.resetFilters();
  assert.equal(list.visible.value.length, 235);
  list.chooseSeason('');
  assert.equal(list.visible.value.length, 317);
  const old = await open({ now: '1' });
  old.marked.add(41001);
  assert.equal(old.visible.value.length, 316);
  assert.equal(old.shareOptions().query.now, 1);
  old.selectFilter({ collect: '' });
  assert.equal(old.legacyNow.value, false);
  assert.equal(old.visible.value.length, 317);
});
