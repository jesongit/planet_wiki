import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { weixinElementClasses } from '../apps/uni/scripts/weixin-style.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const list = dir => readdirSync(new URL('../' + dir, import.meta.url), { recursive: true }).map(name => name.replaceAll('\\', '/'));
const src = 'apps/uni/src/';
const adapters = new Set([
  'WikiImage', 'WikiScroll', 'WikiDialog', 'WikiButton', 'WikiLink', 'WikiIcon', 'WikiDisclosure', 'CommunityLink',
  'SearchField', 'IndexPicker', 'DecorationChoice', 'MarketInput', 'BackupInput',
].map(name => `components/${name}.vue`));
adapters.add('pages/mutual/MarketRange.vue');
adapters.add('pages/mutual/MarketCombobox.vue');
adapters.add('pages/web/index.vue');

test('业务页面和弹窗只维护一份模板，原生控件由适配组件提供', () => {
  for (const file of list(src).filter(f => f.endsWith('.vue') && !adapters.has(f))) {
    assert.doesNotMatch(read(src + file), /<!--\s*#if/, file);
  }
  assert.deepEqual(list(src + 'styles/').filter(file => /^mini.*\.css$/.test(file)), []);
  for (const file of ['main.ts', 'App.vue']) assert.match(read(src + file), /styles\/design\.css/);
});

test('微信样式保留元素含义，避免将语义标签全部映射为 view 选择器', () => {
  const template = '<template><nav class="row"><strong :class="tone">示例</strong><WikiImage /></nav></template>';
  const result = weixinElementClasses().transform(template, 'page.vue').code;
  assert.match(result, /<nav class="wx-nav row"><strong class="wx-strong" :class="tone">/);
  const wxss = read('dist-mp-weixin/app.wxss');
  assert.match(wxss, /\.mobile-drawer-panel\s*>\s*\.wx-nav/);
  assert.doesNotMatch(wxss, /:(?:is|where|has)\(|@container\b|@media[^{}]*(?:[<>])/);
  for (const name of ['SearchBar', 'AnnouncementPanel', 'JournalPanel', 'WikiShell']) {
    assert.match(read(`dist-mp-weixin/components/${name}.wxml`), /<wiki-dialog\b/, name);
  }
  assert.match(read('dist-mp-weixin/pages/mutual/MarketDialog.wxml'), /<wiki-dialog\b/, 'MarketDialog');
  for (const file of list('dist-mp-weixin').filter(f => f.endsWith('.wxml'))) {
    for (const [tag] of read('dist-mp-weixin/' + file).matchAll(/<[\w-]+\s+[^>]+>/g)) {
      const events = [...tag.matchAll(/\s((?:bind|catch):?[\w-]+)=/g)].map(m => m[1]);
      assert.equal(events.length, new Set(events).size, file + ' ' + events);
    }
  }
});

test('微信分页、搜索框、市场表格与套装封面采用可渲染的原生布局', () => {
  const component = file => read('dist-mp-weixin/components/' + file);
  const styles = read('dist-mp-weixin/app.wxss');
  assert.match(component('WikiPager.js'), /!![\w$]+\.href/);
  assert.match(component('SearchField.wxss'), /\.search-submit[^{}]*\{[^}]*margin-left:\s*auto/);
  assert.match(component('WikiImage.wxml'), /<image\b[^>]*\bwebp\b/);
  assert.match(styles, /\.set-cover \.set-cover-img\{[^}]*width:100%;height:100%/);
  const table = component('MarketListing.wxml');
  assert.equal(table.match(/<wiki-scroll\b/g)?.length, 2);
  assert.equal(table.match(/wx:for-item="column"/g)?.length, 2);
  assert.match(component('WikiScroll.wxml'), /<scroll-view\b[^>]*scroll-x=[^>]*scroll-y=/);
  assert.match(read('dist-mp-weixin/pages/guides/decoration.wxml'), /design-item-icon/);
  assert.match(read('dist-mp-weixin/pages/cooking/index.wxml'), /<recipe-card\b/);
  assert.doesNotMatch(component('CardPreview.js'), /pages\/cooking\//);
  assert.match(component('RecipeCard.wxml'), /<recipe-slots\b/);
  assert.match(component('RecipeSlots.wxml'), /<index-picker\b/);
});

test('微信插槽中的图标与实景图有明确尺寸，移动导航保留抽屉主题开关', () => {
  const styles = read('dist-mp-weixin/app.wxss');
  assert.match(styles, /\.shop-seed-icon\{[^}]*width:22px;height:22px/);
  assert.match(styles, /\.photo-frame-wrap \.wiki-plate\{width:100%;height:240px/);
  assert.match(styles, /\.header-actions \.header-theme-toggle[^{}]*\{display:none/);
  assert.match(read('dist-mp-weixin/components/WikiShell.wxml'), /mobile-drawer-tools[\s\S]*切换主题/);
});

test('图鉴只保留一组筛选，花卉保留收集，备份只保留用户信息操作', () => {
  for (const file of list(src).filter(f => f.endsWith('.vue'))) {
    assert.doesNotMatch(read(src + file), /<FilterPicker\b|#advanced\b|catalog-extra-tools/, file);
  }
  const flowers = read('dist-mp-weixin/pages/gardening/flowers.wxml');
  assert.doesNotMatch(flowers, /详情/);
  assert.match(flowers, /<flower-card\b/);
  assert.match(read('dist-mp-weixin/components/FlowerCard.wxml'), /<collect-button\b/);
  const panel = read('dist-mp-weixin/components/JournalPanel.wxml');
  assert.doesNotMatch(panel, /粘贴导入链接|journal-input|backup-input|分享码/);
  assert.match(panel, /上传备份/);
  assert.match(panel, /同步备份/);
});

test('搜索结果超过每组上限时可继续展开', () => {
  const require = createRequire(new URL('../apps/uni/package.json', import.meta.url));
  const { ref, computed } = require('vue');
  const script = read(src + 'components/SearchBar.vue');
  const body = script.slice(script.indexOf('const limit ='), script.indexOf('const resultsRoot'));
  const { stripTypeScriptTypes } = require('node:module');
  const entries = ref(Array.from({ length: 13 }, (_, id) => ({ kind: 'fish', id })));
  const evaluate = Function('ref', 'computed', 'entries', 'keyword', 'searchWiki', 'searchKindLabels',
    stripTypeScriptTypes(body) + '\nreturn { hasMore, limit, groups };');
  const { hasMore, limit, groups } = evaluate(ref, computed, entries, ref('鱼'), rows => rows, { fish: '生物' });
  assert.equal(hasMore.value, true);
  limit.value += 30;
  assert.equal(groups.value[0][1].slice(0, limit.value)[12].id, 12);
  assert.equal(hasMore.value, false);
});
