import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileStyle } from 'vue/compiler-sfc';
import { weixinStyle } from './weixin-style.mjs';
import { tagTone } from '../../../src/lib/tag-tones.ts';
import { isNavGroupActive, isNavLinkCurrent, mobileNavigation, navigation } from '../../../src/lib/navigation.ts';
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const cooking = read('../src/pages/cooking/index.vue') + read('../src/components/RecipeCard.vue');
const dimensions = ['stamina', 'effects', 'appliance', 'tier', 'dishTags', 'dishTagsMeatVeg', 'quality', 'taste'];

test('档位和菜式作为菜名旁的主标签，其余六类副标签按字段配色', () => {
  const sub = cooking.match(/<template #sub>([\s\S]*?)<\/template>/)[1];
  const keys = [...sub.matchAll(/tagTone\('([^']+)'\)/g)].map(match => match[1]);
  assert.match(cooking, /:tier-label="\[recipe\.clientTierCn, dishStyles\(recipe\)/);
  assert.deepEqual(keys.sort(), dimensions.filter(key => !['tier', 'dishTags'].includes(key)).sort());
  assert.doesNotMatch(sub, /tier-dot/);
  assert.equal(cooking.split("tagTone('stamina')").length - 1, 2);
  assert.equal(cooking.split("tagTone('effects')").length - 1, 1);
  assert.doesNotMatch(cooking, /recipe-toggle|CodexFacts|RecipeDetails/);
  const slots = read('../src/components/RecipeSlots.vue');
  assert.match(slots, /recipe\.summary/);
  assert.doesNotMatch(slots, /current\.source|slot-source/);
  assert.match(read('../src/components/CatalogFilters.vue'), /'cooking-filters': kind === 'cooking'/);
});

for (const mini of [false, true]) test(`${mini ? '微信' : '网页'}样式保留八类底色、深色适配并移除菜肴筛选前缀`, () => {
  const source = [read('../../../src/styles/global.css'), read('../src/styles/catalog.css')].join('\n');
  const { code, errors, rawResult } = compileStyle({ source, filename: 'catalog.css', id: 'catalog', postcssPlugins: mini ? [weixinStyle()] : [] });
  assert.deepEqual(errors, []);
  const night = mini ? '.theme-night' : '[data-theme="night"]';
  for (const dark of [false, true]) {
    const backgrounds = dimensions.map(key => {
      const tone = tagTone(key);
      assert.ok(tone, key);
      let base, override;
      rawResult.root.walkRules(rule => {
        if (rule.selectors.some(s => ['.tag', '.tag-xs', `.${tone}`].includes(s))) rule.walkDecls('background', d => { base = d.value; });
        if (rule.selectors.includes(`${night} .${tone}`)) rule.walkDecls('background', d => { override = d.value; });
      });
      assert.ok(base && (base.startsWith('var(') || override), tone);
      return dark ? override ?? base : base;
    });
    assert.equal(new Set(backgrounds).size, dimensions.length);
  }
  assert.match(code, /\.cooking-filters \.filter-group-label::before\s*\{\s*content: none/);
  assert.match(code, /\.cooking-filters \.tier-dot\s*\{\s*display: none/);
});

test('抽屉市场独立分组，三个页签路由往返且各自唯一选中，保留桌面入口与旧链接', () => {
  const links = mobileNavigation.flatMap(group => group.links);
  const market = mobileNavigation.filter(group => group.label === '市场');
  assert.equal(market.length, 1);
  assert.ok(!links.some(([, href]) => href === '/mutual/'));
  assert.deepEqual(market[0].links, [['今日菜价', '/mutual/#crops'], ['物品寄售', '/mutual/#consignments'], ['格连商店', '/mutual/#shop']]);
  const current = active => links.filter(([, href]) => isNavLinkCurrent(href, active)).map(([, href]) => href);
  for (const [, href] of market[0].links) {
    const route = resolveLegacyPath(href);
    assert.equal(route, '/pages/mutual/index' + href.slice(href.indexOf('#')));
    assert.equal(toLegacyUrl(route), href);
    assert.deepEqual(current(href), [href]);
    assert.ok(isNavGroupActive(navigation.find(group => group.label === '市场'), href));
  }
  assert.deepEqual(current('/mutual/'), ['/mutual/#crops']);
  assert.deepEqual(current('/mutual/crops/'), ['/mutual/#crops']);
  assert.deepEqual(current('/mutual/shop/'), ['/mutual/#shop']);
  assert.deepEqual(current('/shop/'), ['/shop/']);
  assert.match(read('../src/pages/mutual/index.vue'), /:active="marketHref\(channel\)"/);
});
