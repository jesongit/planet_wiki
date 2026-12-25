import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { computed, reactive, ref, shallowRef } from 'vue';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { nextReward, rewardGroups, rewardIcon, rewardProgress, rewardText, scoreProgress } from '../src/shared/catalog-rewards.ts';
import * as legacy from '../src/pages/field/lib/recorder.ts';

// 复用数据构建器加载的原站指标模块，无需构建或依赖 dist。
await import('../../../scripts/build-wiki-data.mjs');
const { homepageMetrics } = await import('../../../src/lib/codex-homepage.ts');
const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const fixture = name => JSON.parse(read(`../../../public/data/field/${name}.json`));
const home = { codexHubEntries: homepageMetrics() };
const fieldRecorder = fixture('recorder');
const fieldSeason = fixture('season');
const data = { home, fieldRecorder, fieldSeason };
const component = name => parse(read(`../src/${name}.vue`), { filename: name }).descriptor;
const script = component('components/CatalogRewards').scriptSetup.content;
const strip = source => stripTypeScriptTypes(source.replace(/^import .*$/gm, ''));

function mount(kind, loadVersionedData = async key => data[key]) {
  const state = reactive({ collected: {} });
  const collectionProgress = Function('state', strip(read('../src/shared/home.ts')).replace(/^export /gm, '') + '\nreturn collectionProgress;')(state);
  let mounted;
  const deps = { defineOptions() {}, defineProps: () => ({ kind }), ref, shallowRef, computed, loadVersionedData,
    asset: path => path, catalogError: (_, fallback) => fallback, collectionProgress, rewardGroups, rewardProgress, onMounted(fn) { mounted = fn; } };
  const tool = Function(...Object.keys(deps), strip(script) + '\nreturn { load, step, toggle, inspect, open, picked, visible, multiple, error, pending, progress, current };')(...Object.values(deps));
  assert.equal(mounted, tool.load);
  return { state, ...tool };
}

test('图鉴奖励只依赖主包，旧专题复用相同格式与积分计算，三份页面模板可编译', () => {
  assert.equal(legacy.rewardText, rewardText);
  assert.equal(legacy.scoreProgress, scoreProgress);
  assert.doesNotMatch(script + read('../src/shared/catalog-rewards.ts'), /pages\/field|\.json['"]|collectionScore/);
  for (const id of ['components/CatalogRewards', 'pages/field/recorder', 'pages/field/luca']) {
    const descriptor = component(id);
    const { bindings } = compileScript(descriptor, { id });
    const result = compileTemplate({ filename: id, id, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } });
    assert.deepEqual(result.errors, [], id);
  }
  const template = component('components/CatalogRewards').template.content;
  assert.doesNotMatch(template, /WikiDialog|aria-haspopup|rewards-panel|reward-row|<table/);
  assert.match(template, /v-for="group in visible"[^]*?class="reward-toggle" :aria-expanded=[^]*?@click="toggle\(group.index\)"/);
  assert.equal(template.match(/v-if="multiple && !open" class="reward-arrow"/g)?.length, 2);
  assert.equal(template.match(/class="reward-track flat-bar"/g)?.length, 1);
  assert.match(template, /v-for="row in group.rows"[^]*?class="reward-fill flat-bar-fill"[^]*?@click="inspect\(group.name, row.threshold\)"[^]*?v-if="row.reached"/);
  assert.match(template, /{{ group.marked }}\/{{ group.target }}/);
  assert.match(template, /v-if="group.detail" class="reward-detail"[^]*?{{ group.detail.label }}[^]*?{{ group.marked }}\/{{ group.counter.total }}/);
  const css = component('components/CatalogRewards').styles[0].content;
  assert.match(css, /background: var\(--paper-card\)/);
  assert.match(css, /\.reward-label, .reward-value \{ white-space: nowrap/);
  assert.doesNotMatch(css, /repeating-linear-gradient|#504a41|#302e2a/);
  assert.match(template, /实际收集度与领奖以游戏为准/);
  assert.doesNotMatch(template, /已领取|可领取|积分|分数/);
});

test('八类43个核实档位、沐雪季5档全部按原表展示，临界值正确进入下一档', () => {
  const groups = home.codexHubEntries.flatMap(({ category }) => rewardGroups(category, fieldRecorder, home.codexHubEntries, fieldSeason));
  assert.equal(groups.length, 9);
  assert.equal(groups.filter(g => !g.seasonal).flatMap(g => g.milestones).length, 43);
  assert.deepEqual(rewardGroups('materials', fieldRecorder, home.codexHubEntries), []);
  for (const source of [...fieldRecorder.categories, ...fieldRecorder.seasons]) {
    const { milestones } = groups.find(group => group.name === source.name);
    assert.deepEqual(milestones, source.milestones);
    for (const [index, row] of milestones.entries()) {
      assert.equal(nextReward(milestones, row.threshold - 1), row);
      assert.equal(nextReward(milestones, row.threshold), milestones[index + 1]);
    }
  }
});

test('生物只按手账物种去重，星级不叠加，沐雪季万象独立计数并与分类同时更新', async () => {
  const calls = [];
  const tool = mount('creatures', async key => { calls.push(key); return data[key]; });
  assert.deepEqual(calls, []);
  await Promise.all([tool.load(), tool.load()]);
  assert.deepEqual(calls, ['fieldRecorder', 'home', 'fieldSeason']);
  assert.deepEqual(tool.progress.value.map(g => [g.name, g.counter.total]), [['鱼', 139], ['昆虫', 96], ['赶海生物', 82], ['沐雪季万象', 48]]);
  const ids = [41001, 41082, 41318, 43069, 44124, 41001, 48003, 48004, 48005, 48007, 48008].map(String);
  tool.state.collected.creatures = ids;
  tool.state.creatureStars = { '41001': 3 };
  assert.deepEqual(tool.progress.value.map(g => g.marked), [3, 1, 1, 4]);
  assert.equal(tool.current.value.name, '鱼');
  assert.equal(tool.open.value, false);
  tool.step(-1);
  assert.equal(tool.current.value.name, '沐雪季万象');
  tool.step(1);
  assert.equal(tool.current.value.name, '鱼');
  tool.step(-1);
  tool.toggle(tool.current.value.index);
  assert.equal(tool.open.value, true);
  assert.equal(tool.current.value.next.threshold, 5);
  tool.state.collected.creatures.push('41097');
  assert.deepEqual(tool.progress.value.map(g => g.marked), [4, 1, 1, 5]);
  assert.equal(tool.current.value.next.threshold, 15);
  tool.state.collected = { creatures: fieldSeason.creatures.filter(c => c.s1).map(c => String(c.id)) };
  assert.deepEqual(tool.progress.value.map(g => g.marked), [24, 12, 12, 48]);
  assert.equal(tool.current.value.next, undefined);
  tool.toggle(tool.current.value.index);
  tool.state.collected = {};
  await tool.load();
  assert.equal(tool.current.value.marked, 0);
  assert.equal(calls.length, 3);
});

test('任一分类展开均固定顺序展示四条独立完整进度，点击任一条收起并保留该组', async () => {
  const tool = mount('creatures');
  await tool.load();
  const titles = () => tool.visible.value.map(g => g.title);
  const ordered = ['水生生物', '昆虫', '赶海生物', '沐雪季万象'];
  assert.equal(tool.multiple.value, true);
  for (const index of [2, 3, 1, 0]) {
    assert.deepEqual(titles(), [tool.current.value.title]);
    tool.toggle(tool.current.value.index);
    assert.deepEqual(titles(), ordered);
    assert.deepEqual(tool.visible.value.map(g => g.rows.length), [4, 3, 4, 5]);
    tool.inspect('鱼', 45);
    assert.equal(tool.visible.value[0].detail.label, '万象礼券 · 数量待核实');
    tool.inspect('沐雪季万象', 48);
    assert.equal(tool.visible.value.filter(g => g.detail).length, 1);
    assert.match(tool.visible.value[3].detail.label, /万象之书 ×1 · 称号：风雪无阻的 · 称号：探索者/);
    assert.deepEqual(titles(), ordered);
    tool.toggle(index);
    assert.deepEqual(titles(), [ordered[index]]);
    assert.equal(tool.picked.value, null);
  }
  tool.inspect('鱼', 20);
  tool.step(-1);
  assert.equal(tool.picked.value, null);
  assert.deepEqual(titles(), ['沐雪季万象']);
});

test('单组点击只切换一项奖励，支持全部档位和已集齐时的末档，明细跟随手账', async () => {
  for (const kind of ['flowers', 'crop-variants', 'furniture', 'appearance', 'cooking']) {
    const tool = mount(kind);
    await tool.load();
    assert.equal(tool.multiple.value, false);
    tool.toggle(0);
    assert.equal(tool.visible.value.length, 1);
    assert.equal(tool.open.value, false);
    assert.equal(tool.current.value.detail.threshold, tool.current.value.next.threshold);
    tool.toggle(0);
    assert.equal(tool.current.value.detail, undefined);
    for (const row of tool.current.value.rows) {
      tool.inspect(tool.current.value.name, row.threshold);
      assert.equal(tool.current.value.detail.label, row.label);
      tool.inspect(tool.current.value.name, row.threshold);
      assert.equal(tool.current.value.detail, undefined);
    }
    tool.toggle(0);
    tool.state.collected[kind] = tool.current.value.counter.ids.split(',');
    assert.equal(tool.current.value.detail.reached, true);
    tool.toggle(0);
    tool.toggle(0);
    assert.equal(tool.current.value.detail.threshold, tool.current.value.rows.at(-1).threshold);
  }
});

test('作物和花材按别名去重，菜品按配方 ID，家具服饰按物品 ID，非生物不请求奇季', async () => {
  for (const [kind, id, total, alias] of [['crop-variants', '50156', 85, '30214'], ['flowers', '50194', 93, '50195'],
    ['cooking', '2110024', 157], ['furniture', '1101', 965], ['appearance', '21500', 690]]) {
    const calls = [];
    const tool = mount(kind, async key => { calls.push(key); return data[key]; });
    await tool.load();
    assert.deepEqual(calls, ['fieldRecorder', 'home']);
    assert.equal(tool.progress.value.length, 1);
    assert.equal(tool.current.value.counter.total, total);
    tool.state.collected = { [kind]: ['2010024', '99999999'] };
    assert.equal(tool.current.value.marked, 0, kind);
    if (alias) {
      tool.state.collected.codex = [alias];
      assert.equal(tool.current.value.marked, 1, kind);
    }
    tool.state.collected[kind] = [id];
    assert.equal(tool.current.value.marked, 1, kind);
  }
});

test('48 档主图逐一对应货币与图鉴实物，称号只有名称；不匹配的奖励不借图', () => {
  const items = ['currencies', 'codex'].flatMap(name => JSON.parse(read(`../../../public/data/${name}.json`)));
  const rows = [...fieldRecorder.categories, ...fieldRecorder.seasons].flatMap(group => group.milestones);
  const icons = new Set();
  for (const { rewards } of rows) {
    const [first] = rewards;
    const icon = rewardIcon(first);
    assert.ok(icon);
    assert.equal(icon, items.find(item => first.id === item.id && first.name === item.name)?.icon);
    assert.ok(readFileSync(new URL(`../../../public/${icon}`, import.meta.url)).length);
    icons.add(icon);
    for (const extra of rewards.slice(1)) {
      assert.match(extra.name, /^称号：/);
      assert.equal(rewardIcon(extra), undefined);
    }
  }
  assert.equal(icons.size, 11);
  assert.equal(rewardIcon({ id: 200005, name: '同编号错误名称' }), undefined);
  assert.equal(rewardIcon({ id: 999999, name: '万象礼券' }), undefined);
});

test('水生生物截图 60/70 对应四节点与两处角勾，数量冲突保留未知且不改变原表', async () => {
  const tool = mount('creatures');
  await tool.load();
  tool.state.collected.creatures = tool.current.value.counter.ids.split(',').slice(0, 60);
  const { title, marked, target, rows, counter } = tool.current.value;
  assert.equal(title, '水生生物');
  assert.equal(`${marked}/${target}`, '60/70');
  assert.equal(counter.total, 139);
  assert.deepEqual(rows.map(r => [r.threshold, r.reached, r.fill]), [[20,true,100],[45,true,100],[70,false,60],[100,false,0]]);
  for (const row of rows.slice(1, 3)) {
    assert.equal(row.icon, rows[0].icon);
    assert.equal(row.label, '万象礼券 · 数量待核实');
  }
  assert.deepEqual(fieldRecorder.categories.find(g => g.name === '鱼').milestones.map(r => r.threshold), [20, 100]);
  for (const group of tool.progress.value.filter(g => !g.seasonal)) {
    assert.ok(readFileSync(new URL(`../../../public/${group.symbol}`, import.meta.url)).length);
  }
});

test('档距适配窄屏，按档独立填充，最高奖励封顶后显示图鉴真实分母', () => {
  const groups = home.codexHubEntries.flatMap(({ category }) => rewardGroups(category, fieldRecorder, home.codexHubEntries, fieldSeason));
  for (const group of groups) {
    const { milestones, counter: { total } } = group;
    const max = milestones.at(-1).threshold;
    const thresholds = group.name === '鱼' ? [20, 45, 70, 100] : milestones.map(m => m.threshold);
    for (let n = 0; n <= total; n++) {
      const { target, rows } = rewardProgress(group, n);
      assert.equal(target, thresholds.find(t => t > n) ?? total);
      assert.deepEqual(rows.filter(r => r.reached).map(r => r.threshold), thresholds.filter(t => t <= n));
      assert.equal(rows.reduce((sum, r) => sum + r.gap, 0), max);
      assert.ok(rows.every(r => r.gap > 0 && r.fill >= 0 && r.fill <= 100 && r.reached === (r.fill === 100)));
      assert.ok(Math.abs(Math.min(n, max) - rows.reduce((sum, r) => sum + r.fill / 100 * r.gap, 0)) < 1e-6);
    }
  }
});

test('加载失败或指标为空时不伪造零进度，可重试恢复', async () => {
  let attempt = 0;
  const tool = mount('cooking', async key => {
    if (key !== 'home') return data[key];
    if (++attempt === 1) throw new Error('offline');
    return attempt === 2 ? { codexHubEntries: [] } : home;
  });
  for (let i = 0; i < 2; i++) {
    await tool.load();
    assert.ok(tool.error.value);
    assert.equal(tool.current.value, undefined);
    assert.equal(tool.pending.value, false);
  }
  await tool.load();
  assert.equal(tool.error.value, '');
  assert.equal(tool.current.value.name, '烹饪制造');
});
