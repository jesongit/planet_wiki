import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// 直接执行两端条件编译的路由和滚动逻辑，不需要构建小程序。
const shared = new URL('../apps/uni/src/shared/', import.meta.url);
const hooks = registerHooks({
  load(url, context, next) {
    const file = new URL(url);
    if (!url.startsWith(shared.href) || !file.search) return next(url, context);
    const source = readFileSync(file, 'utf8').replace(/^\s*\/\/\s*#(ifdef|ifndef) H5\s*\r?\n([\s\S]*?)^\s*\/\/\s*#endif\s*$/gm,
      (_, mode, body) => (file.search === '?h5') === (mode === 'ifdef') ? body : '');
    return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(source) };
  },
});
const mp = await import(new URL('routes.ts?mp', shared));
const h5 = await import(new URL('routes.ts?h5', shared));
const links = await import(new URL('links.ts?mp', shared));
hooks.deregister();

function stack(...urls) {
  const page = url => {
    const { path, pairs } = mp.splitHref(url);
    return { route: path.slice(1), options: Object.fromEntries(pairs.map(pair => pair.split('='))) };
  };
  const pages = urls.map(page);
  globalThis.getCurrentPages = () => pages.slice();
  globalThis.uni = {
    navigateTo({ url }) { assert.ok(pages.length < 10); pages.push(page(url)); },
    redirectTo({ url }) { pages.splice(-1, 1, page(url)); },
    reLaunch({ url }) { pages.splice(0, pages.length, page(url)); },
    navigateBack({ delta = 1 } = {}) { assert.ok(delta > 0 && delta < pages.length); pages.splice(-delta); },
  };
  return pages;
}

const home = '/pages/index/index';
const list = '/pages/creatures/index';
const open = mp.navigateToLegacy;

test('翻页替换当前列表，连续详情可原生返回，页内返回链接恢复同一列表实例', async () => {
  const pages = stack(home, list);
  await open('/creatures/page/7/?q=海+鱼');
  assert.equal(pages.length, 2);
  const original = pages[1];
  assert.deepEqual(mp.pageOptions(original.options), { page: '7', q: '海 鱼' });
  Object.assign(original, { filters: { season: '春' }, scrollTop: 1080 });
  await Promise.all([open('/creatures/42/'), open('/creatures/42/')]);
  assert.equal(pages.length, 3);
  await open('/creatures/42/');
  assert.equal(pages.length, 3);
  await open('/creatures/43/');
  assert.equal(pages.length, 4);
  uni.navigateBack();
  assert.equal(pages.at(-1).options.id, '42');
  await open('/creatures/43/');
  await open('/creatures/');
  assert.equal(pages.at(-1), original);
  assert.equal(original.scrollTop, 1080);
  assert.equal(original.filters.season, '春');
});

test('从菜单进入新栏目保留来源，再选栈中栏目和当前栏目都从第一页开始', async () => {
  const pages = stack(home, list + '?page=8&now=1');
  const original = pages[1];
  await open('/shop/', true);
  uni.navigateBack();
  assert.equal(pages.at(-1), original);
  await open('/creatures/8/');
  await open('/creatures/', true);
  assert.equal(pages.length, 2);
  assert.notEqual(pages[1], original);
  assert.deepEqual(pages[1].options, {});
  const fresh = pages[1];
  await open('/creatures/', true);
  assert.notEqual(pages[1], fresh);
  assert.equal(pages.length, 2);
  for (const href of ['/shop/', '/cooking/', '/neighbors/', '/world/', '/achievements/']) await open(href, true);
  assert.ok(pages.length <= 5);
  await open('/', true);
  assert.equal(pages.length, 1);
});

test('共用组件的不同栏目按 view 区分，菜单回到原栏目时清除旧参数', async () => {
  const pages = stack(home, '/pages/catalog/supplemental?view=titles&q=abc');
  const titles = pages[1];
  const other = mp.stage3Routes.find(row => row.uni === '/pages/catalog/supplemental' && row.view !== 'titles');
  await open(other.web, true);
  assert.equal(pages[1], titles);
  assert.equal(pages.at(-1).options.view, other.view);
  await open('/titles/', true);
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[1].options, { view: 'titles' });
});

test('分享直达详情没有来源时替换为列表，满栈仍能打开详情', async () => {
  const pages = stack('/pages/appearance/set-detail?id=9');
  await open('/appearance/sets/');
  assert.deepEqual(pages.map(page => page.route), ['pages/appearance/sets']);
  const full = stack(...Array(10).fill(home));
  await open('/neighbors/5/');
  assert.equal(full.length, 10);
  assert.equal(full.at(-1).options.id, '5');
});

test('保留分享参数、锚点和外链，异步锚点查询不滚动已返回的页面', async () => {
  const pages = stack(home, '/pages/world/index');
  await open('/#homeEventsSection');
  assert.equal(pages.at(-1).options.anchor, 'homeEventsSection');
  await open('/furniture/page/3/?q=A%2BB&filter-tag=海洋#item-32');
  assert.deepEqual(mp.pageOptions(pages.at(-1).options), { page: '3', q: 'A+B', 'filter-tag': '海洋', anchor: 'item-32' });
  const url = 'https://example.org/?a=1&b=2#section';
  await open(url);
  assert.equal(mp.pageOptions(pages.at(-1).options).url, url);
  uni.navigateBack();
  let finish;
  const offsets = [];
  uni.pageScrollTo = ({ scrollTop }) => offsets.push(scrollTop);
  uni.createSelectorQuery = () => ({
    select: () => ({ boundingClientRect() {} }), selectViewport: () => ({ scrollOffset() {} }),
    exec(callback) { finish = () => callback([{ top: 12 }, { scrollTop: 90 }]); },
  });
  await links.scrollToAnchor('item-32');
  finish();
  await links.scrollToAnchor('item-32');
  uni.navigateBack();
  finish();
  assert.deepEqual(offsets, [102]);
});

test('H5 菜单继续走浏览器历史并保留页码、多值参数和锚点', async () => {
  const pushed = [];
  globalThis.getApp = () => ({ $router: { push: route => pushed.push(route) } });
  await h5.navigateToLegacy('/furniture/page/3/?tag=A&tag=B#item-32', true);
  assert.equal(pushed[0].path, '/furniture/page/3/');
  assert.deepEqual(pushed[0].query.tag, ['A', 'B']);
  assert.equal(pushed[0].hash, '#item-32');
  assert.equal(pushed[0].state.__type__, 'navigateTo');
});
