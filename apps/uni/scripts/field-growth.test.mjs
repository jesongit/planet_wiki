import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { growthRoute, upcomingGrowth, filterGrowth } from '../src/pages/field/lib/luca.ts';
import { rewardText, scoreProgress } from '../src/pages/field/lib/recorder.ts';

const read = key => JSON.parse(readFileSync(new URL(`../../../public/data/field/${key}.json`, import.meta.url), 'utf8'));
const luca = read('luca');
const recorder = read('recorder');
const [hexia, tafa] = luca.galaxies.map(galaxy => growthRoute(luca, galaxy));

test('成长页保留原直达地址并移除相互引流，记录员仅展示登记奖励', async () => {
  const { resolveLegacyPath, toLegacyUrl } = await import('../src/shared/routes.ts');
  const page = path => readFileSync(new URL(`../src/pages/${path}.vue`, import.meta.url), 'utf8');
  assert.doesNotMatch(page('achievements/index'), /fieldLuca|fieldRecorder|pages\/field\//);
  for (const slug of ['luca', 'recorder']) {
    const href = `/guides/${slug}/`;
    assert.doesNotMatch(page('field/' + slug), /WikiLink|href="\/achievements\//);
    assert.equal(toLegacyUrl(resolveLegacyPath(href)), href);
  }
  const rewardPage = page('field/recorder');
  assert.match(rewardPage, /<h1 class="fg-title">记录员登记奖励<\/h1>/);
  assert.match(rewardPage, /title: '记录员登记奖励'/);
  assert.doesNotMatch(rewardPage, /categories|seasons|分类奖励|奇季奖励|collectionProgress/);
  for (const field of ['rank.title', 'rank.threshold', 'rank.rewards', 'scoreProgress(']) assert.ok(rewardPage.includes(field));
});

test('两条路线仅三处不同，初始空位不算后续增量', () => {
  assert.deepEqual(hexia.filter((row, i) => row.title !== tafa[i].title).map(row => row.level), [4, 14, 20]);
  assert.match(hexia[3].title, /星纹/);
  assert.match(tafa[3].title, /星蕾/);
  assert.equal(hexia[19].title, tafa[3].title);
  assert.match(tafa[13].title, /塔法/);
  for (const route of [hexia, tafa]) {
    assert.equal(route.length, 40);
    assert.equal(route[0].buds, null);
    const start = upcomingGrowth(route, 1);
    assert.equal(start.next.level, 2);
    assert.equal(start.buds, 800);
    assert.deepEqual(Object.fromEntries(start.gains.map(g => [g.name, [g.first, g.total]])), {
      '露卡果实空位': [7, 9], '种植地块': [3, 55], '友邻入住上限': [17, 4],
    });
    assert.equal(upcomingGrowth(route, 39).buds, 60);
    assert.deepEqual(upcomingGrowth(route, 40), { next: undefined, gains: [], buds: 0 });
  }
});

test('等级精确检索与后续、专属和首次解锁筛选可叠加', () => {
  const pick = (filter, q = '') => filterGrowth(hexia, 12, filter, q).map(row => row.level);
  assert.deepEqual(pick('全部', ' 1 '), [1]);
  assert.deepEqual(pick('星系专属'), [4, 14, 20]);
  assert.deepEqual(pick('后续等级', '第4级'), []);
  assert.deepEqual(pick('重要解锁', '友邻入住上限'), [17]);
  assert.deepEqual(pick('后续等级', '高山'), [13]);
  assert.deepEqual(pick('全部', '种星耕牧人'), [40]);
  assert.equal(pick('全部', '种植地块').length, 11);
});

test('手填分数校验和每档前后进度', () => {
  const progress = value => scoreProgress(recorder.levels, String(value));
  for (const text of ['', ' ', '1.1', '-1', '8e2', '+1', '800分', '123456789012345678']) assert.equal(progress(text), null);
  assert.equal(progress(0).current.level, 1);
  assert.equal(progress(0).gap, 800);
  assert.equal(progress(400).percent, 50);
  for (const { threshold, level } of recorder.levels.slice(1)) {
    assert.equal(progress(threshold - 1).gap, 1);
    assert.equal(progress(threshold - 1).next.level, level);
    assert.equal(progress(threshold).current.level, level);
    assert.equal(progress(threshold + 1).current.level, level);
  }
  assert.equal(progress(48000).next, null);
  assert.equal(progress(48001).percent, 100);
  assert.equal(progress(800).gap, 1000);
});

test('无初始虚拟物、冲突档和错误的奇季奖励单位', () => {
  assert.equal(rewardText(recorder.levels[0].rewards), '');
  assert.match(rewardText(recorder.levels[1].rewards), /露芽 ×10$/);
  const thresholds = name => recorder.categories.find(c => c.name === name).milestones.map(m => m.threshold);
  assert.ok(!thresholds('鱼').some(n => n === 45 || n === 70));
  assert.ok(!thresholds('昆虫').includes(30));
  const levels = recorder.seasons[0].milestones;
  assert.deepEqual(levels.map(row => row.threshold), [5, 15, 25, 35, 48]);
  assert.equal(rewardText(levels.at(-1).rewards), '万象之书 ×1 · 称号：风雪无阻的 · 称号：探索者');
});
