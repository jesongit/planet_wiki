import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { birthdayOnTimeline, currentCalendarMonth, nextMonthBirthdays } from '../../../src/lib/timeline-calendar.ts';
import { remainingSeasonCreatures } from '../src/pages/index/season-preview.ts';
import { searchWiki } from '../src/shared/search.ts';
import { homeNavigation } from '../../../src/lib/navigation.ts';

const winter = Date.parse('2026-12-15T00:00:00+08:00');
const feb = { month: 2, day: 9, npcId: 1008 };
const dec = { month: 12, day: 8 };

test('生日预告跳过空月，按北京时间自然日跨年，保留同日所有友邻', () => {
  const same = { ...feb, npcId: 9999 };
  const birthdays = [dec, { month: 3, day: 2 }, feb, same];
  const startMs = Date.parse('2027-02-08T16:00:00Z');
  assert.deepEqual(nextMonthBirthdays(birthdays, winter), { next: [feb, same], startMs, days: 56 });
  assert.equal(nextMonthBirthdays(birthdays, winter - 1).days, 57);
  assert.equal(nextMonthBirthdays(birthdays, Date.parse('2026-12-31T16:00:00Z')).days, 39);
});

test('本月未到或今天生日只放在月轴，次日零点才出现下一次预告', () => {
  const start = Date.parse('2027-02-09T00:00:00+08:00');
  for (const now of [start - 1, start, start + 86_399_999]) {
    assert.equal(nextMonthBirthdays([dec, feb], now), undefined);
    assert.equal(birthdayOnTimeline(feb, currentCalendarMonth(now), now).status, now < start ? 'upcoming' : 'active');
  }
  assert.deepEqual(nextMonthBirthdays([feb, dec], start + 86_400_000).next, [dec]);
});

test('忽略无效日期，闰日不顺延，跨世纪查找下一闰年', () => {
  const leap = { month: 2, day: 29 };
  const invalid = [{}, { month: 13, day: 1 }, { month: 2, day: 30 }, { month: 2, day: 0 }, { month: 4, day: 31 }];
  assert.equal(nextMonthBirthdays([], winter), undefined);
  assert.equal(nextMonthBirthdays(invalid, winter), undefined);
  const now = Date.parse('2100-02-01T00:00:00+08:00');
  assert.equal(birthdayOnTimeline(leap, currentCalendarMonth(now), now), undefined);
  assert.equal(nextMonthBirthdays([...invalid, leap], Date.parse('2096-03-01')).startMs, Date.parse('2104-02-29T00:00:00+08:00'));
});

test('首页按换季整点切换未标记数，旧版、空清单和范围外不误报', () => {
  const end = '2027-02-25T06:00:00+08:00';
  const preview = {
    calendar: [{ season: '冬季', start: '2026-12-04T06:00:00+08:00', endExclusive: end },
      { season: '春季', start: end, endExclusive: '2027-05-31T06:00:00+08:00' }],
    leaving: { 冬季: [10, 11], 春季: [10] },
  };
  const marked = id => id === 10;
  assert.equal(remainingSeasonCreatures(undefined, winter, marked), undefined);
  assert.equal(remainingSeasonCreatures(preview, Date.parse(end) - 1, marked), 1);
  assert.equal(remainingSeasonCreatures(preview, Date.parse(end), marked), 0);
  assert.equal(remainingSeasonCreatures(preview, Date.parse('2028-01-01'), marked), undefined);
  preview.leaving.冬季 = [];
  assert.equal(remainingSeasonCreatures(preview, winter, marked), undefined);
});

test('进度看板的换季缺口直达生物图鉴双筛选，保留搜索和手账按钮', () => {
  const home = readFileSync(new URL('../src/pages/index/index.vue', import.meta.url), 'utf8');
  const astro = readFileSync(new URL('../../../src/pages/index.astro', import.meta.url), 'utf8');
  for (const page of [home, astro]) {
    assert.match(page, /home-directory-title[\s\S]*?快捷菜单[\s\S]*?homeNavigation/);
    assert.doesNotMatch(page, /更多导航|home-guide-links?|const guides =/);
    assert.match(page, /progress-storybook-board[\s\S]*?class="home-leaving"[\s\S]*?progress-grid-compact/);
  }
  assert.match(astro, /class="home-leaving" href="\/creatures\/\?leaving=1&missing=1"/);
  assert.match(home, /const leavingHref = "\/creatures\/\?leaving=1&missing=1"/);
  assert.match(home, /<WikiLink\b[^>]*v-if="remaining !== undefined"[^>]*class="home-leaving"[^>]*:href="leavingHref"/);
  assert.match(home, /remaining \? remaining \+ ' 种未标记' : '已全部标记'/);
  assert.match(home, /<WikiButton\b[^>]*class="home-quick-search"[^>]*@click="search"/);
  assert.match(home, /<WikiButton\b[^>]*aria-label="导出手账进度"[^>]*@click="exportJournal"/);
});

test('露卡树及记录员登记奖励仅在快捷菜单展示一次，成就页不重复', () => {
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
