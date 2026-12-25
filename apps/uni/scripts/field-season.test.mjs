import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { compileScript, parse } from 'vue/compiler-sfc';
import { creatureStarMatches, filterCreatures, sortCreatures } from '../src/shared/creatures.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = name => read(`../src/pages/${name}.vue`);
const script = name => stripTypeScriptTypes(parse(page(name)).descriptor.scriptSetup.content.replace(/^import [^;]+;/gm, ''));

const rows = [
  { id: 41001, name: '三色锦鲤', en: 'Koi', cat: '河鱼', inHomepageCodex: true },
  { id: 41002, name: '草鱼', en: 'Grass Carp', cat: '河鱼', inHomepageCodex: true },
  { id: 41003, name: '蜻蜓', en: 'Dragonfly', cat: '昆虫', inHomepageCodex: true },
];

test('星级筛选按手账进度匹配，3 星含焕彩且独立档位只筛焕彩', () => {
  const stars = { 41001: 1, 41002: 4 };
  const level = (marked, id) => (!marked ? 0 : id === 41003 ? 3 : stars[id] ?? 0);
  const pick = (want, marked = () => true) =>
    filterCreatures(rows, { creatureStar: want }, marked, id => level(marked(id), id)).map(row => row.id);
  assert.deepEqual(pick('1'), [41001]);
  assert.deepEqual(pick('2'), []);
  assert.deepEqual(pick('3'), [41002, 41003]);
  assert.deepEqual(pick('4'), [41002]);
  for (const [want, star, expected] of [['1', 1, true], ['1', 2, false], ['3', 3, true], ['3', 4, true], ['4', 3, false], ['4', 4, true], ['2', 0, false]]) {
    assert.equal(creatureStarMatches(want, star), expected, `${want}/${star}`);
  }
  // 未标记生物不落入任何星级档位。
  assert.deepEqual(pick('1', () => false), []);
  assert.deepEqual(pick('3', id => id === 41003), [41003]);
  // 多选任一命中即可。
  assert.deepEqual(pick('1、4'), [41001, 41002]);
  // 换季清单下线后不再读取专题数据。
  assert.doesNotMatch(read('../src/pages/creatures/index.vue'), /catalog-season|fieldSeason|chooseSeason/);
});

test('旧换季专题页只替换路由到普通图鉴，未知参数不出现在链接里', () => {
  const urls = [];
  const deps = {
    onLoad: fn => fn({ season: 'spring', s1: '1', missing: '1', leaving: '1', secret: 'x' }), pageOptions: q => q,
    window: { location: { replace: href => urls.push(href) } }, uni: { redirectTo: ({ url }) => urls.push(url) },
    onShareAppMessage: noop, onShareTimeline: noop,
  };
  const share = Function(...Object.keys(deps), script('field/season') + '\nreturn shareOptions();')(...Object.values(deps));
  assert.deepEqual(urls, ['/creatures/?missing=1', '/pages/creatures/index?missing=1']);
  assert.equal(share.path, '/pages/creatures/index');
  assert.deepEqual(share.query, { missing: 1 });
  assert.doesNotMatch(page('field/season'), /WikiShell|loadVersionedData|catalog-season/);
});

function noop() {}

test('用途问号在星级前，卡片、用途、标记独立操作，图鉴共用一个弹窗和原结果流', () => {
  for (const name of ['creatures/index', 'creatures/detail', 'creatures/CreatureActions', 'field/season']) {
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
  assert.match(page('creatures/index'), /filterCreatures\(creatures\.value, \{ \.\.\.picks, keyword: keyword\.value \}, collected, creatureLevel\)/);
  assert.match(page('creatures/CreatureActions'), /<slot \/>[\s\S]*@click\.stop="choose\(level\)"/);
  assert.match(read('../src/components/ItemUsesButton.vue'), /@click\.stop\.prevent=/);
});

test('生物筛选保持既有排序与标记联动', () => {
  const collected = new Set([41002]);
  const sorted = sortCreatures(rows, 'id', 'asc', id => collected.has(id));
  assert.deepEqual(sorted.map(row => row.id), [41001, 41002, 41003]);
  assert.deepEqual(filterCreatures(rows, { collect: 'missing' }, id => collected.has(id)).map(row => row.id), [41001, 41003]);
});
