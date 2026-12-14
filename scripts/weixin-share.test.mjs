import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shareCard, shareTimeline } from '../apps/uni/src/shared/weixin-share.ts';

const src = new URL('../apps/uni/src/', import.meta.url);
const { pages } = JSON.parse(readFileSync(new URL('pages.json', src), 'utf8'));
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

test('四种详情卡片与朋友圈使用相同的公开 ID，不传播其他参数', () => {
  const details = pages.filter(({ path }) => path.endsWith('detail'));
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
    ['furniture/index', { page: 3, focus: 42 }, 'page=3&focus=42'],
    ['catalog/supplemental', { view: 'gift-boxes' }, 'view=gift-boxes'],
    ['starsea-travel/index', { anchor: 'island-7' }, 'anchor=island-7'],
    ['world/index', { anchor: 'tv' }, 'anchor=tv'],
  ]) {
    const page = { path: `/pages/${route}`, title: '测试', query: { ...privateQuery, ...query }, imageUrl: privateQuery.url };
    assert.equal(shareTimeline(page).query, expected);
    assert.equal(shareCard(page).path, page.path + (expected ? '?' + expected : ''));
    assert.ok(shareCard(page).imageUrl.endsWith('/assets/pwa/site-logo-512.png'));
  }
});
