import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { islandUnlockHint, islandUnlockLegend, starseaIslandHref, starseaMapPath } from '../src/lib/starsea-travel.ts';
import { resolveLegacyPath, toLegacyUrl } from '../apps/uni/src/shared/routes.ts';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const { maps } = JSON.parse(read('public/data/starsea-map.json'));
const require = createRequire(new URL('../apps/uni/package.json', import.meta.url));
const { ref, computed, watch, nextTick } = require('vue');
const page = read('apps/uni/src/pages/starsea-travel/index.vue');
const script = require('vue/compiler-sfc').parse(page).descriptor.scriptSetup.content;
const setup = Function('ref', 'computed', 'watch', 'islandUnlockHint', 'location', 'history',
  stripTypeScriptTypes(script.slice(script.indexOf('const data ='), script.indexOf('function syncLocation'))) +
  '\nreturn { data, selected, map, unlockHint, syncSelection, selectIsland, specialtyKey };');

for (const [zone, first, later] of [['H83', 97, 10], ['T31', 47, 51], ['H84', 88, 23]]) {
  test(`${zone} 初始岛与后开岛的深链、切换及解锁提示`, async () => {
    const region = maps.find(map => map.name.endsWith(zone));
    assert.equal(region.islands.filter(pin => pin.unlockVisits === 0).length, 8);
    assert.equal(region.islands.filter(pin => pin.unlockVisits === 8).length, 4);
    const hashes = [];
    const view = setup(ref, computed, watch, islandUnlockHint, {}, { pushState: (_, title, hash) => hashes.push(hash) });
    view.data.value = { maps: maps.map(({ id, name, islands }) => ({ id, name, points: islands })), islands: maps.flatMap(map => map.islands) };
    for (const id of [first, later]) {
      for (const href of [starseaMapPath + '#island-' + id, starseaIslandHref(id)]) {
        assert.equal(toLegacyUrl(resolveLegacyPath(href)), href);
      }
      view.syncSelection('island-' + id);
      assert.equal(view.map.value.name, region.name);
      assert.equal(view.selected.value.id, id);
      assert.equal(view.unlockHint.value, id === first ? '本星域初始开放' : '探索完本星域最初开放的 8 座岛后解锁');
    }
    await nextTick();
    view.specialtyKey.value = 'flowers-1';
    view.selectIsland(first);
    await nextTick();
    assert.equal(view.specialtyKey.value, 'flowers-1');
    assert.equal(view.unlockHint.value, '本星域初始开放');
    assert.deepEqual(hashes, ['#island-' + first]);
    view.selectIsland(maps.find(map => map.id !== region.id).islands[0].id);
    await nextTick();
    assert.equal(view.specialtyKey.value, '');
  });
}

test('双端保留星号图例和详情提示，未知条件不当作初始开放', () => {
  assert.equal(islandUnlockHint(), '');
  assert.match(islandUnlockHint(6), /6 座岛/);
  assert.match(islandUnlockLegend, /★.*初始岛屿.*解锁/);
  for (const source of [page, read('src/pages/starsea-travel.astro')]) {
    assert.match(source, /unlockVisits \? '★' : ''/);
    assert.match(source, /\{\s*islandUnlockLegend\s*\}/);
    assert.match(source, /\{\s*unlockHint\s*\}/);
  }
});
