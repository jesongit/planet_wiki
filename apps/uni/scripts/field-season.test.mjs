import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';
import * as lib from '../src/shared/catalog-season.ts';
import * as old from '../src/pages/field/lib/season.ts';
import { filterCreatures, sortCreatures } from '../src/shared/creatures.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ecology = JSON.parse(read('../../../public/data/field/season.json'));
const index = [...ecology.creatures.map(row => ({ ...row, inHomepageCodex: true })).reverse(),
  ...Array.from({ length: 5 }, (_, i) => ({ ...ecology.creatures[0], id: 99000 + i, inHomepageCodex: false }))];
const page = name => read(`../src/pages/${name}.vue`);
const script = name => stripTypeScriptTypes(parse(page(name)).descriptor.scriptSetup.content.replace(/^import [^;]+;/gm, ''));
const code = script('creatures/index');
const noop = () => {};
async function open(query = {}, fail = false) {
  const marked = reactive(new Set());
  const calls = [];
  const deps = { ...lib, filterCreatures, sortCreatures, computed, reactive, ref, shallowRef, watch,
    onLoad: fn => fn(query), onShow: noop, onHide: noop, onUnload: noop, pageOptions: q => q,
    onShareTimeline: noop, onShareAppMessage: noop, uni: { getSystemInfoSync: () => ({ windowWidth: 375 }) },
    clearTimeout: noop, setTimeout: noop, catalogPageSize: 20, useCatalogDialog: () => ({ detailId: ref(0) }), useCatalogFeed: () => ({}),
    isCollected: (kind, id) => { assert.equal(kind, 'creatures'); return marked.has(id); },
    catalogError: e => e.message, loadListData: async () => index,
    loadVersionedData: async key => { calls.push(key); if (fail && calls.length === 1) throw new Error('retry'); return ecology; },
    buildFilterRows: () => [{ dim: 'limits', pills: ['collect','season','time','weather'].map(filterKey => ({ filterKey })) }],
    creatureQuality: noop,
  };
  const state = Function(...Object.keys(deps), code + `\nreturn { chooseSeason, seasonKey, includeS1, visible, now, urgent, missing, leaving, picks, page,
    selectFilter, resetFilters, filtersOpen, rows, shareOptions, loadSeason, seasonError, seasonPending };`)(...Object.values(deps));
  await Promise.resolve();
  return { ...state, marked, calls };
}

test('普通图鉴不请求专题，按原顺序保留图鉴外条目，换季按需加载一次并替换限制行', async () => {
  const s = await open();
  assert.deepEqual(s.visible.value, index);
  assert.deepEqual(s.calls, []);
  s.selectFilter({ season: '秋季、夏季', collect: 'missing、done' });
  s.page.value = 2;
  s.filtersOpen.value = true;
  s.chooseSeason('winter');
  await Promise.resolve();
  assert.equal(s.page.value, 1);
  assert.equal(s.filtersOpen.value, false);
  assert.equal(s.picks.season, '');
  assert.equal(s.picks.collect, '');
  assert.deepEqual(s.rows.value[0].pills.map(p => p.filterKey), ['time', 'weather']);
  assert.equal(s.visible.value.length, 219);
  s.chooseSeason('spring');
  assert.deepEqual(s.calls, ['fieldSeason']);
  s.chooseSeason('');
  assert.deepEqual(s.visible.value, index);
  assert.equal(s.rows.value[0].pills.length, 4);
  assert.equal(s.shareOptions().query.season, undefined);
});

test('同一图鉴叠加四季、S1、离开、手账、分类、天气与昼夜，与旧清单逐 ID 对照', async () => {
  assert.equal(old.seasonList, lib.seasonList);
  const s = await open({ season: 'current' });
  for (const [i, label] of lib.seasons.entries()) {
    s.chooseSeason(lib.seasonOptions[i + 1].key);
    for (const s1 of [false, true]) {
      s.includeS1.value = s1;
      const full = lib.seasonList(ecology, label, s1, id => id === 41074);
      s.marked.add(41074);
      for (const leaving of [false, true]) for (const missing of [false, true])
        for (const period of ['', '白天', '夜晚']) for (const weather of ['', '雪天', '雨天', '任意天气'])
          for (const cat of ['', '河鱼', '海鱼', '赶海生物', '昆虫']) {
            s.selectFilter({ collect: missing ? 'missing' : '', leaving: leaving ? '1' : '', category: cat, time: period, weather });
            const expected = lib.filterSeason(full, { period, weather, cat, missing, leaving });
            assert.deepEqual(s.visible.value.map(a => a.id), expected.map(a => a.id));
          }
    }
  }
});

test('旧首页参数和手选季节可分享，标记变更实时更新缺口，零条离开不回退全量', async () => {
  const s = await open({ leaving: '1', missing: '1' });
  s.now.value = Date.parse('2027-01-10T12:00:00+08:00');
  assert.equal(s.visible.value.length, 34);
  s.selectFilter({ category: '河鱼', weather: '雪天' });
  assert.deepEqual(s.visible.value.map(a => a.id), [41074,41075]);
  s.marked.add(41074);
  assert.deepEqual(s.visible.value.map(a => a.id), [41075]);
  assert.equal(s.urgent.value, 33);
  assert.equal(s.missing.value, 218);
  assert.equal(s.shareOptions().query.season, 'current');
  s.resetFilters();
  s.chooseSeason('summer');
  assert.equal(s.leaving.value.length, 46);
  s.includeS1.value = true;
  s.selectFilter({ leaving: '1' });
  assert.equal(s.visible.value.length, 47);
  assert.ok(s.visible.value.some(a => a.id === 44155));
  assert.deepEqual(s.shareOptions().query, { season: 'summer', s1: 1, leaving: '1', missing: undefined, now: undefined, page: undefined });
  s.chooseSeason('autumn');
  assert.equal(s.visible.value.length, 0);
  s.resetFilters();
  assert.equal(s.visible.value.length, 163);
  assert.equal(s.seasonKey.value, 'autumn');
});

test('季节数据不可用可重试或退出，日历外允许手选，不错误显示普通列表', async () => {
  const s = await open({ season: 'current' }, true);
  assert.equal(s.seasonError.value, 'retry');
  assert.equal(s.visible.value.length, 0);
  await s.loadSeason();
  s.now.value = Date.parse(ecology.calendar.at(-1).endExclusive);
  assert.equal(s.seasonPending.value, true);
  assert.equal(s.visible.value.length, 0);
  s.chooseSeason('winter');
  assert.equal(s.visible.value.length, 219);
  s.chooseSeason('');
  assert.equal(s.visible.value.length, 322);
});

test('旧专题仅替换路由，分享新图鉴，屏蔽未知参数', () => {
  const urls = [];
  const deps = { ...lib, onLoad: fn => fn({ season: 'spring', s1: '1', missing: '1', leaving: '1', secret: 'x' }), pageOptions: q => q,
    window: { location: { replace: href => urls.push(href) } }, uni: { redirectTo: ({ url }) => urls.push(url) },
    onShareAppMessage: noop, onShareTimeline: noop };
  const share = Function(...Object.keys(deps), script('field/season') + '\nreturn shareOptions();')(...Object.values(deps));
  const suffix = '?season=spring&s1=1&leaving=1&missing=1';
  assert.deepEqual(urls, ['/creatures/' + suffix, '/pages/creatures/index' + suffix]);
  assert.equal(share.path, '/pages/creatures/index');
  assert.deepEqual(share.query, { season: 'spring', s1: '1', leaving: '1', missing: '1' });
  assert.deepEqual(lib.seasonQuery({ season: 'x&leaving=1', s1: 'bad' }, true), { season: 'current', s1: '0', missing: '0', leaving: '0' });
  assert.doesNotMatch(page('field/season'), /WikiShell|loadVersionedData/);
});

test('用途问号在星级前，卡片、用途、标记独立操作，图鉴共用一个弹窗和原结果流', () => {
  for (const name of ['creatures/index','creatures/detail','creatures/CreatureActions','field/season']) {
    const { descriptor, errors } = parse(page(name));
    assert.deepEqual(errors, []);
    compileScript(descriptor, { id: name, inlineTemplate: true });
  }
  for (const name of ['creatures/index', 'creatures/detail']) {
    assert.equal(page(name).match(/<ItemUsesDialog /g)?.length, 1);
    assert.match(page(name), /<CreatureActions [^>]*>\s*<ItemUsesButton :id="animal.id" @open="useId = \$event"/);
  }
  assert.match(page('creatures/index'), /<CatalogRewards kind="creatures"/);
  assert.match(page('creatures/index'), /:href="creatureDetailUrl\(animal.id\)"/);
  assert.match(page('creatures/CreatureActions'), /<slot \/>[\s\S]*@click\.stop="choose\(level\)"/);
  assert.match(read('../src/components/ItemUsesButton.vue'), /@click\.stop\.prevent=/);
});
