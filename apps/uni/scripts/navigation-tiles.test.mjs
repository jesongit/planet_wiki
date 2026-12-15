import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileScript, parse } from 'vue/compiler-sfc';
import { navigation, mobileNavigation, homeNavigation, isNavGroupActive, isNavLinkCurrent } from '../../../src/lib/navigation.ts';
import { resolveLegacyPath, toLegacyUrl } from '../src/shared/routes.ts';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const growth = [['露卡树成长', '/guides/luca/'], ['记录员登记奖励', '/guides/recorder/']];

test('快捷菜单保留旧四项，成长页路由可往返，激活状态不与攻略重复', () => {
  for (const groups of [navigation, mobileNavigation]) {
    assert.ok(!groups.some(g => g.label === '更多'));
    const quick = groups.filter(g => g.label === '快捷菜单');
    assert.equal(quick.length, 1);
    assert.deepEqual(quick[0].links, [
      ['家具套装', '/furniture/sets/'], ['服饰套装', '/appearance/sets/'],
      ['生长链', '/gardening/chains/'], ['星海奇季', '/world/'], ...growth,
    ]);
    for (const [label, href] of growth) {
      const path = resolveLegacyPath(href);
      assert.equal(path, `/pages/field/${href.split('/')[2]}`);
      assert.equal(toLegacyUrl(path), href);
      assert.deepEqual(groups.flatMap(g => g.links).filter(([, url]) => isNavLinkCurrent(url, href)), [[label, href]]);
      assert.deepEqual(navigation.filter(g => isNavGroupActive(g, href)).map(g => g.label), ['快捷菜单']);
    }
  }
});

test('首页四个分组保留原有入口，成长链接各出现一次', () => {
  assert.equal(homeNavigation.length, 4);
  assert.deepEqual(homeNavigation.map(g => g.links.map(([, url]) => url)), [
    ['/mutual/#crops', '/mutual/#consignments', '/mutual/#shop'],
    ['/gardening/chains/', '/gardening/cultivation/'],
    ['/furniture/sets/', '/appearance/sets/', '/guides/decoration/'],
    ['/neighbors/', '/starsea-travel/', '/world/', ...growth.map(([, url]) => url)],
  ]);
});

test('静态站和应用共用抽屉磁贴和桌面交互，双端脚本与模板可编译', () => {
  const source = read('../src/components/WikiShell.vue');
  const nav = read('../../../src/components/Nav.astro');
  for (const page of [source, nav]) {
    assert.match(page, /nav-drop-menu drawer-nav-grid/);
    assert.match(page, /nav-drop-item[^\n]*drawer-nav-chip/);
    assert.match(page, /bindDesktopMenus\(nav/);
  }
  assert.match(nav, /<details [^>]*name="desktop-navigation"/);
  assert.match(source, /<WikiButton class="nav-drop-trigger"[\s\S]*?:aria-expanded=/);
  const css = read('../../../src/styles/global.css');
  assert.match(css, /\.drawer-nav-grid\s*\{[^}]*grid-template-columns: repeat\(auto-fill/);
  assert.match(css, /\.drawer-nav-chip\s*\{[^}]*overflow-wrap: anywhere/);
  assert.doesNotMatch(css, /\.nav-drop-wrap:(hover|focus-within)/);
  for (const platform of ['ifdef', 'ifndef']) {
    const src = source.replace(/\/\/ #(ifdef|ifndef) H5\b([\s\S]*?)\/\/ #endif/g, (_, dir, code) => dir === platform ? code : '');
    const { descriptor, errors } = parse(src);
    assert.deepEqual(errors, []);
    const compiled = compileScript(descriptor, { id: 'wiki-shell', inlineTemplate: true });
    assert.equal(compiled.content.includes('bindDesktopMenus'), platform === 'ifdef');
  }
});
