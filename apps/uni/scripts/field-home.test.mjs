import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { birthdayCalendar, calendarToday, weekdays } from '../../../src/lib/birthday-calendar.ts';
import { searchWiki } from '../src/shared/search.ts';
import { homeNavigation } from '../../../src/lib/navigation.ts';

const winter = Date.parse('2026-12-15T00:00:00+08:00');
const feb = { month: 2, day: 9, npcId: 1008, name: '甲' };
const dec = { month: 12, day: 8, npcId: 1009, name: '乙' };

test('按北京时间切换今天，跨年翻月，周一开头并补全每周', () => {
  const midnight = Date.parse('2026-12-31T16:00:00Z');
  const previous = birthdayCalendar([feb, dec], midnight - 1);
  const next = birthdayCalendar([feb, dec], midnight);
  assert.equal(previous.cells.find(c => c.today).day, 31);
  assert.equal(next.cells.find(c => c.today).day, 1);
  assert.equal(previous.monthId + 1, next.monthId);
  assert.equal(next.year, 2027);
  assert.equal(next.month, 1);
  assert.equal(next.friends.length, 0);
  assert.equal(weekdays[next.cells.findIndex(c => c.today)], '五');
  assert.equal(next.cells.length % 7, 0);
  const back = birthdayCalendar([feb, dec], midnight, next.monthId - 1);
  assert.equal(back.cells.some(c => c.today), false);
  assert.deepEqual(back.friends, previous.friends);
});

test('保留同日所有友邻、姓名和独立跳转地址，空日期不显示生日', () => {
  const calendar = birthdayCalendar([dec, { ...feb, npcId: 9999, name: '丙' }, feb], winter, calendarToday(winter).monthId + 2);
  assert.equal(calendar.cells.length, 28);
  assert.deepEqual(calendar.cells[8].friends.map(b => b.href), ['/neighbors/1008/', '/neighbors/9999/']);
  assert.deepEqual(calendar.friends.map(b => b.label), ['2月9日 · 甲生日', '2月9日 · 丙生日']);
  assert.equal(calendar.cells.filter(c => c.friends.length).length, 1);
});

test('无效日期不顺延，闰日只在闰年出现', () => {
  const dates = [0, 29, 30, 31, 10.5].map(day => ({ ...feb, day }));
  for (const year of [2000, 2027, 2028, 2100]) {
    const calendar = birthdayCalendar(dates, winter, year * 12 + 1);
    assert.equal(calendar.friends.length, [2000, 2028].includes(year) ? 1 : 0);
  }
});

test('首页只展示生日月历，标记进度在前，保留搜索和手账按钮', () => {
  const home = readFileSync(new URL('../src/pages/index/index.vue', import.meta.url), 'utf8');
  const astro = readFileSync(new URL('../../../src/pages/index.astro', import.meta.url), 'utf8');
  for (const page of [home, astro]) {
    assert.match(page, /home-directory-title[\s\S]*?其他[\s\S]*?homeNavigation/);
    assert.doesNotMatch(page, /更多导航|home-guide-links?|const guides =|home-leaving|seasonPreview|leaving=1|HomeTimeline|Timeline\.astro/);
    assert.match(page, /progress-storybook-board[\s\S]*?progress-grid-compact[\s\S]*?id="homeCalendar"><BirthdayCalendar/);
  }
  for (const path of ['../src/components/BirthdayCalendar.vue', '../../../src/components/BirthdayCalendar.astro']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /birthdayCalendar\(/);
    assert.match(source, /cell.friends/);
    assert.match(source, /friend.href/);
    assert.doesNotMatch(source, /activities|milestones|timeline/);
  }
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
