import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { computed, ref, shallowRef, watch, nextTick } from 'vue';
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc';
import { upgrade } from '../src/pages/field/lib/homes.ts';
import { findFlowers } from '../src/pages/field/lib/hair.ts';
import { estimatePrice, recipeIndex } from '../src/pages/field/lib/cooking.ts';

const read = name => JSON.parse(readFileSync(new URL(`../../../public/data/${name}.json`, import.meta.url), 'utf8'));

const component = name => parse(readFileSync(new URL(`../src/${name}.vue`, import.meta.url), 'utf8'), { filename: name }).descriptor;

test('三项工具与旧入口共用主体，统一模板均可编译', () => {
  for (const name of ['components/GuideTools', 'pages/cooking/index', 'pages/guides/decoration', 'pages/gardening/flowers',
    'pages/field/cooking', 'pages/field/homes', 'pages/field/hair']) {
    const descriptor = component(name);
    const { bindings } = compileScript(descriptor, { id: name });
    const result = compileTemplate({ id: name, filename: name, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } });
    assert.deepEqual(result.errors, [], name);
  }
});

function mountTool(kind, loadVersionedData, embedded = true) {
  const script = component('components/GuideTools').scriptSetup.content.replace(/^import .*$/gm, '');
  const deps = { defineProps: () => ({ kind, embedded }), defineEmits: () => () => {}, loadVersionedData,
    ref, shallowRef, computed, watch, upgrade, findFlowers };
  return Function(...Object.keys(deps), stripTypeScriptTypes(script) +
    '\nreturn { load, failed, plan, selectCurrent, cooking, query, filter, visibleFlowers, exchange, page };')(...Object.values(deps));
}

test('仅请求已打开的工具，失败后重试，内嵌与旧入口均提供熟练度说明', async () => {
  for (const [kind, key] of [['homes', 'fieldHomes'], ['hair', 'fieldHair'], ['cooking', 'fieldCooking']]) {
    const calls = [];
    const tool = mountTool(kind, async name => {
      calls.push(name);
      if (calls.length === 1) throw new Error('offline');
      return read(`field/${kind}`);
    });
    await nextTick();
    assert.equal(tool.failed.value, true);
    await tool.load();
    assert.equal(tool.failed.value, false);
    assert.deepEqual(calls, [key, key]);
    if (kind === 'homes') {
      tool.selectCurrent(3);
      assert.equal(tool.plan.value.remaining, 100000);
    } else if (kind === 'hair') {
      tool.page.value = 2;
      tool.exchange.value = true;
      tool.query.value = '56216';
      await nextTick();
      assert.equal(tool.page.value, 1);
      assert.equal(tool.visibleFlowers.value[0].name, '星漫风铃草');
    } else {
      const legacy = mountTool(kind, async () => read('field/cooking'), false);
      await nextTick();
      assert.deepEqual(legacy.cooking.value.stages, tool.cooking.value.stages);
      assert.deepEqual(tool.cooking.value.stages.map(row => row.bonusPercent), [0, 10, 15, 20]);
      assert.match(tool.cooking.value.notes[0], /掌握后可批量烹饪/);
      assert.doesNotMatch(component('components/GuideTools').template.content, /试算|同类盛宴|visibleDishes|每份基础售价/);
    }
  }
});

test('房屋升级只累计区间内的升级费用，已达目标费用为零', () => {
  const { levels, criteria } = read('field/homes');
  assert.equal(upgrade(levels, 1, 5).remaining, 106200);
  assert.equal(upgrade(levels, 3, 5).remaining, 100000);
  assert.equal(upgrade(levels, 4, 5).to.requiredScore, 1000);
  assert.equal(upgrade(levels, 2, 2).remaining, 0);
  assert.equal(upgrade(levels, 3, 2), null);
  assert.equal(upgrade(levels, 0, 5), null);
  assert.equal(criteria.length, 9);
  assert.deepEqual(criteria.find(row => row.name === '重复相似度').tiers.map(row => row.points), [-20, -40]);
});

test('花材按编号、花名和品质查找，兑换候选独立且能跳转园艺图鉴', () => {
  const { flowers, exchangeFlowers, modes, colors } = read('field/hair');
  const gardening = new Set(read('gardening').flowers.map(row => row.materialId));
  assert.equal(colors.length, 10);
  assert.deepEqual(modes.map(row => row.exchangeCost), [200, 120, 1]);
  assert.equal(findFlowers(flowers, ' 50195 ', '白色')[0].name, '白百合');
  assert.equal(findFlowers(flowers, '50195', '蓝色').length, 0);
  assert.equal(findFlowers(flowers, '星漫风铃草', '').length, 0);
  assert.equal(findFlowers(exchangeFlowers, '星漫风铃草', '')[0].id, 56216);
  for (const row of [...flowers, ...exchangeFlowers]) assert.ok(gardening.has(row.id));
});

test('熟练度试算保留未取整售价，拒绝空值、负数和不安全输入', () => {
  const { stages } = read('field/cooking');
  assert.deepEqual(stages.map(row => estimatePrice('50', row.bonusPercent).total), [50, 55, 57.5, 60]);
  assert.deepEqual(estimatePrice('1', 15), { added: 0.15, total: 1.15 });
  for (const value of ['', '0', '-2', '1.2', '1e2', '9999999999999999']) assert.equal(estimatePrice(value, 15), null);
});

test('按成品编号找到同类盛宴，跳转使用菜谱编号并排除自链', () => {
  const dishes = recipeIndex(read('field/cooking'));
  const links = new Set(read('cooking').map(row => row.id));
  assert.equal(dishes.length, 166);
  assert.equal(dishes.find(row => row.id === 2110027).feast.id, 2140025);
  assert.equal(dishes.filter(row => !row.feast).length, 12);
  for (const row of dishes) {
    assert.ok(links.has(row.id));
    if (row.category === '神秘菜肴') assert.equal(row.feast, undefined);
    if (row.feast) {
      assert.notEqual(row.feast.id, row.id);
      assert.equal(row.feast.category, row.category);
      assert.ok(links.has(row.feast.id));
    }
  }
});
