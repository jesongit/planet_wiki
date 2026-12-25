import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shareCard, shareTimeline } from '../apps/uni/src/shared/weixin-share.ts';

const src = new URL('../apps/uni/src/', import.meta.url);
const config = JSON.parse(readFileSync(new URL('pages.json', src), 'utf8'));
const pages = [...config.pages, ...config.subPackages.flatMap(({ root, pages }) => pages.map(({ path }) => ({ path: `${root}/${path}` })))];
const privateQuery = { uid: '123456', token: 'secret', q: '昵称', url: 'https://example.org', import: 'backup' };

test('每个路由显式注册微信分享回调，中转和错误页只转发首页', () => {
  for (const { path } of pages) {
    const code = readFileSync(new URL(`${path}.vue`, src), 'utf8');
    const fallback = ['pages/errors/not-found', 'pages/web/index'].includes(path);
    assert.match(code, /onShareAppMessage\(/, path);
    assert.equal(code.includes('onShareTimeline('), !fallback, path);
    if (fallback) assert.match(code, /path: "\/pages\/index\/index"/);
    const page = { path: '/' + path, title: '星布谷星笺', query: privateQuery };
    assert.equal(shareCard(page).path, page.path);
    assert.equal(shareTimeline(page).query, '');
    assert.equal(shareCard(page).title, page.title);
    assert.match(shareCard(page).imageUrl, /^https:\/\/[^/]+\/assets\//);
  }
});

test('嵌入工具只允许所在页的准确工具名，专题定位只允许十进制正整数', () => {
  for (const [path, allowed] of [['cooking/index', 'cooking'], ['gardening/flowers', 'hair'], ['guides/decoration', 'homes']]) {
    for (const tool of ['cooking', 'homes', 'hair', 'hair&token=1', 'Cooking', ' homes', '']) {
      const page = { path: '/pages/' + path, title: '工具', query: { ...privateQuery, tool, item: 4, pool: 5, id: 1 } };
      const expected = tool === allowed ? `tool=${tool}` : '';
      assert.equal(shareTimeline(page).query, expected);
      assert.equal(shareCard(page).path, page.path + (expected ? '?' + expected : ''));
    }
  }
  for (const [path, key] of [['field/islets', 'id'], ['field/voyage', 'pool'], ['guides/appraisal', 'item']]) {
    for (const value of [0, -2, NaN, '0', '01', '1.1', '1e2', ' 1', '+1', '2&uid=3', '1234567890123456']) {
      const page = { path: '/pages/' + path, title: '定位', query: { ...privateQuery, [key]: value } };
      assert.equal(shareTimeline(page).query, '');
      assert.equal(shareCard(page).path, page.path);
    }
  }
});

test('换季状态只在兼容页保留未标记参数，普通图鉴只带 now 和标记，采集物品 ID 必须和用途工具一起出现', () => {
  function check(route, query, expected) {
    const page = { path: '/pages/' + route, title: '图鉴', query: { ...privateQuery, ...query } };
    assert.equal(shareTimeline(page).query, expected);
    assert.equal(shareCard(page).path, page.path + (expected ? '?' + expected : ''));
  }
  for (const season of ['current', 'spring', 'summer', 'autumn', 'winter']) {
    check('field/season', { season, leaving: '1', missing: 0, s1: 1 }, 'missing=0');
    check('creatures/index', { season, leaving: '1', missing: 0, s1: 1 }, 'missing=0');
  }
  for (const value of ['Winter', 'winter&uid=1', 'fall', '2', '00', 'true', '1#x']) {
    check('field/season', { season: value, leaving: value, missing: value, s1: value }, '');
    check('creatures/index', { season: value, leaving: value, missing: value, s1: value }, '');
  }
  check('field/season', { missing: 1, leaving: '1', s1: 1 }, 'missing=1');
  check('creatures/index', { now: 1, missing: 1 }, 'now=1&missing=1');
  check('gathering/index', { view: 'all', tool: 'uses', id: 30104, season: 'summer', s1: 1 }, 'view=all&tool=uses&id=30104');
  for (const id of [undefined, 0, '01', -1, '1234567890123456', '1&uid=2']) check('gathering/index', { tool: 'uses', id }, 'tool=uses');
  for (const tool of [undefined, 'Uses', 'uses&uid=2', 'hair']) check('gathering/index', { tool, id: 1 }, '');
  check('cooking/index', { tool: 'uses', id: 1, season: 'winter', s1: 1 }, '');
});

test('四种详情卡片与朋友圈使用相同的公开 ID，不传播其他参数', () => {
  const details = pages.filter(({ path }) => path.endsWith('set-detail') || /^pages\/(creatures|neighbors)\/index$/.test(path));
  assert.equal(details.length, 4);
  for (const { path } of details) {
    const page = { path: '/' + path, title: '详情', query: { ...privateQuery, id: 109, page: 3 } };
    assert.equal(shareCard(page).path, `/${path}?id=109`);
    assert.equal(shareTimeline(page).query, 'id=109');
    assert.ok(!('path' in shareTimeline(page)));
    for (const id of [NaN, 0, -1, '1&uid=123']) {
      assert.equal(shareTimeline({ ...page, query: { id } }).query, '');
    }
  }
});

test('按路由保留频道、分页与定位参数，拒绝跨页参数和外部封面', () => {
  for (const [route, query, expected] of [
    ['mutual/index', { 'market-tab': 'consignments', id: 1 }, 'market-tab=consignments'],
    ['mutual/index', { 'market-tab': 'shop&uid=1' }, ''],
    ['creatures/index', { page: 'all', now: 1 }, 'page=all&now=1'],
    ['creatures/index', { page: 2, now: 1, leaving: 0, missing: '1', s1: 1 }, 'page=2&now=1&missing=1'],
    ['creatures/index', { leaving: '1', missing: 0 }, 'missing=0'],
    ['creatures/index', { leaving: 2, missing: '1&uid=3' }, ''],
    ['neighbors/index', { id: 1005, anchor: 'letters' }, 'id=1005&anchor=letters'],
    ['neighbors/index', { id: 1005, anchor: 'letters#1' }, 'id=1005'],
    ['creatures/index', { id: 41001, anchor: 'letters' }, 'id=41001'],
    ['field/islets', { id: '11', pool: 9, item: 7 }, 'id=11'],
    ['field/voyage', { pool: 7, id: 9, item: 3 }, 'pool=7'],
    ['guides/appraisal', { item: '41001', pool: 4, id: 5 }, 'item=41001'],
    ['field/hair', { tool: 'hair' }, ''],
    ['field/season', { leaving: 1, missing: 0, s1: 1 }, 'missing=0'],
    ['field/season', { leaving: '1&uid=1', missing: 2, s1: 'yes' }, ''],
    ['field/uses', { id: 60342, leaving: 1 }, 'id=60342'],
    ['field/economy', { id: '41001' }, 'id=41001'],
    ['field/friends', { id: 1005 }, 'id=1005'],
    ['field/souvenirs', { id: 1009 }, 'id=1009'],
    ['field/uses', { id: '4&q=5' }, ''],
    ['furniture/index', { page: 3, focus: 42 }, 'page=3&focus=42'],
    ['catalog/supplemental', { view: 'gift-boxes' }, 'view=gift-boxes'],
    ['catalog/supplemental', { view: 'entertainment', anchor: 'catalog-90053', q: '私密搜索' }, 'view=entertainment'],
    ['catalog/supplemental', { view: 'entertainment&uid=1' }, ''],
    ['index/index', { view: 'entertainment' }, ''],
    ['starsea-travel/index', { anchor: 'island-7' }, 'anchor=island-7'],
    ['world/index', { anchor: 'tv' }, 'anchor=tv'],
  ]) {
    const page = { path: `/pages/${route}`, title: '测试', query: { ...privateQuery, ...query }, imageUrl: privateQuery.url };
    assert.equal(shareTimeline(page).query, expected);
    assert.equal(shareCard(page).path, page.path + (expected ? '?' + expected : ''));
    assert.ok(shareCard(page).imageUrl.endsWith('/assets/pwa/site-logo-512.png'));
  }
});
