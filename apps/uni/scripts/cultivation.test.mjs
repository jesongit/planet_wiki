import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { compileStyle, parse } from 'vue/compiler-sfc';
import { weixinStyle } from './weixin-style.mjs';
import { flowerQuality } from '../../../src/lib/flower-quality.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const vue = read('../src/pages/gardening/cultivation.vue');
const astro = read('../../../src/pages/gardening/cultivation.astro');
const css = read('../../../src/styles/global.css');

test('同一条路线内的亲本、中间花和目标各取自身品质，旧 tier 和缺品质均可用', () => {
  const script = parse(vue).descriptor.scriptSetup.content;
  const tree = script.slice(script.indexOf('function buildTree('), script.indexOf('const cache ='));
  const buildTree = Function(`${stripTypeScriptTypes(tree)}\nreturn buildTree;`)();
  const [a, b, hybrid, other, goal] = [flowerQuality(0), { tier: 'blue' }, flowerQuality(2), undefined,
    { ...flowerQuality(3), tier: 'purple' }].map((quality, plantId) => ({ plantId, quality, color: '白' }));
  const { nodes, joins } = buildTree({ goal, steps: [[a, b, hybrid], [hybrid, other, goal]] });
  assert.equal(joins.length, 2);
  assert.deepEqual(nodes.map(node => node.kind), ['parent', 'parent', 'hybrid', 'parent', 'goal']);
  const web = vue.match(/class="route-flower"[^>]*:data-icon-tier="([^"]+)"/)[1];
  const fallback = astro.match(/class:list=\{\["route-flower"[^>]*data-icon-tier=\{([^}]+)\}/)[1];
  for (const [arg, expression, items] of [['node', web, nodes], ['flower', fallback, nodes.map(node => node.flower)]]) {
    const getTier = Function(arg, `return ${expression};`);
    assert.deepEqual(items.map(getTier), ['white', 'blue', 'purple', undefined, 'gold']);
  }
  for (const source of [vue, astro]) {
    assert.doesNotMatch(source, /\.route-flower\.is-(?:goal|hybrid)/);
    assert.match(source, /\.route-flower\s*\{[^}]*color: var\(--ink\)/);
  }
});

for (const mini of [false, true]) test(`${mini ? '微信' : '网页'}路线节点复用图鉴日夜底色，目标只加内边线`, () => {
  const { rawResult, errors } = compileStyle({ source: css, filename: 'global.css', id: 'routes',
    postcssPlugins: mini ? [weixinStyle()] : [] });
  assert.deepEqual(errors, []);
  const rules = new Map();
  rawResult.root.walkRules(rule => {
    for (const selector of rule.selectors) {
      if (!rules.has(selector)) rules.set(selector, {});
      rule.walkDecls(d => { rules.get(selector)[d.prop] = d.value; });
    }
  });
  const fill = selector => rules.get(selector)['--quality-icon-fill'];
  const shared = ':is(.thumb-box, .market-quality-icon, .route-flower)[data-icon-tier]';
  const color = fill(mini ? '.route-flower[data-icon-tier]' : shared);
  assert.equal(color, fill(mini ? '.thumb-box[data-icon-tier]' : shared));
  assert.match(color, /var\(--tier\).*var\(--paper-card\)/);
  for (const code of ['white', 'blue', 'purple', 'gold']) {
    const token = `--tier-${code === 'white' ? 'gray' : code}`;
    assert.equal(rules.get(`[data-icon-tier="${code}"]`)['--tier'], `var(${token})`);
    assert.ok(rules.get(mini ? 'page' : ':root')[token]);
    assert.ok(rules.get(mini ? '.theme-night' : '[data-theme="night"]')[token]);
  }
  assert.equal(rules.get('.route-flower').background, 'var(--quality-icon-fill, var(--paper-soft))');
  assert.match(rules.get('.route-flower.is-goal')['box-shadow'], /^inset /);
  assert.equal(rules.get('.route-flower.is-goal').background, undefined);
});

test('微信花卉图鉴和路线覆盖窄屏常量，旧内核按日夜纸张色合成相同品质底色', () => {
  const controls = read('../src/styles/weixin-controls.css');
  const source = [css, controls, read('../src/styles/catalog.css')].join('\n');
  const { rawResult, errors } = compileStyle({ source, filename: 'app.css', id: 'app', postcssPlugins: [weixinStyle()] });
  assert.deepEqual(errors, []);
  assert.match(read('../src/pages/gardening/flowers.vue'), /class="grid compact-grid catalog-list flower-cards"/);
  const declarations = selector => {
    const result = {};
    rawResult.root.walkRules(rule => {
      if (rule.selectors.includes(selector)) rule.walkDecls(d => { result[d.prop] = d.value; });
    });
    return result;
  };
  for (const list of ['.flower-cards', '.route-cards']) {
    const card = declarations(`${list} .card-tier-orb[data-icon-tier]`);
    assert.equal(card.background, declarations('.route-cards .route-flower[data-icon-tier]').background);
    assert.match(card.background, /^linear-gradient\(var\(--flower-paper\), var\(--flower-paper\)\) var\(--tier,/);
    assert.match(card['box-shadow'], /var\(--tier,/);
    for (const theme of ['page', '.theme-night']) {
      const palette = declarations(theme);
      const overlay = declarations(theme === 'page' ? list : `${theme} ${list}`)['--flower-paper'];
      const rgb = palette['--paper-card'].match(/[\da-f]{2}/gi).map(hex => parseInt(hex, 16));
      assert.equal(overlay, `rgba(${rgb.join(', ')}, .61)`);
    }
  }
  assert.match(declarations('.tier-blue .card-tier-orb').background, /^#c5dcf7$/);
});
