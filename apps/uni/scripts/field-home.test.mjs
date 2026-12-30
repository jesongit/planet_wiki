import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchWiki } from '../src/shared/search.ts';
import { homeNavigation } from '../../../src/lib/navigation.ts';

test('首页保留导航、进度、搜索和手账，移除友邻生日月历及定时刷新', () => {
  const home = readFileSync(new URL('../src/pages/index/index.vue', import.meta.url), 'utf8');
  const astro = readFileSync(new URL('../../../src/pages/index.astro', import.meta.url), 'utf8');
  for (const page of [home, astro]) {
    assert.match(page, /home-directory-title[\s\S]*?其他[\s\S]*?homeNavigation/);
    assert.doesNotMatch(page, /更多导航|home-guide-links?|const guides =|home-leaving|seasonPreview|leaving=1|HomeTimeline|Timeline\.astro/);
    assert.match(page, /progress-storybook-board[\s\S]*?progress-grid-compact/);
    assert.doesNotMatch(page, /友邻生日月历|BirthdayCalendar|homeCalendar|homeEventsSection/);
  }
  assert.doesNotMatch(home, /setInterval\(/);
  assert.match(home, /<WikiButton\b[^>]*class="home-quick-search"[^>]*@click="search"/);
  assert.match(home, /<WikiButton\b[^>]*aria-label="导出手账进度"[^>]*@click="exportJournal"/);
});

test('露卡树及记录员登记奖励仅在「其他」展示一次，成就页不重复', () => {
  const links = homeNavigation.flatMap(group => group.links);
  const growth = links.filter(([, href]) => /^\/guides\/(season|uses|luca|recorder)\/$/.test(href));
  assert.deepEqual(growth, [['露卡树成长', '/guides/luca/'], ['记录员登记奖励', '/guides/recorder/']]);
  const achievements = readFileSync(new URL('../src/pages/achievements/index.vue', import.meta.url), 'utf8');
  assert.doesNotMatch(achievements, /\/guides\/(luca|recorder)\//);
  assert.match(achievements, /<CatalogFilters\b[\s\S]*?<WikiPager\b[\s\S]*?<\/CatalogFilters>/);
});

test('探索成长双列菜单的记录员登记奖励独占末行，手机保持单列', () => {
  const group = homeNavigation.find(({ label }) => label === '探索成长');
  assert.equal(group.links.length, 5);
  assert.equal(group.links.at(-1)[1], '/guides/recorder/');
  const css = readFileSync(new URL('../src/styles/home.css', import.meta.url), 'utf8');
  const wide = css.match(/@media \(min-width: 561px\) \{([\s\S]*?)\n\}/)[1];
  assert.match(wide, /\.home-directory-wide \.home-directory-link:last-child:nth-child\(even\) \{ grid-column: 1 \/ -1;/);
  assert.doesNotMatch(css.replace(wide, ''), /\.home-directory-wide\b/);
});

test('首页沿用全站中英文、拼音和编号检索', () => {
  const koi = { id: 41001, kind: 'creature', name: '三色锦鲤', en: 'Calico Koi', py: 'sansejinli' };
  for (const query of ['三色锦鲤', 'Calico Koi', 'ssjl', 'sansejinli', '#041001', 'id：41001', '三色 koi']) {
    assert.deepEqual(searchWiki([koi], query), [koi]);
  }
  assert.deepEqual(searchWiki([koi], ' '), []);
  assert.deepEqual(searchWiki([koi], '未收录'), []);
});
