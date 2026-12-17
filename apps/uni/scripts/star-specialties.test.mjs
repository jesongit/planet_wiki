import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSpecialties } from '../../../src/lib/starsea-specialties.ts';

test('特产仅统计当前地图，跨岛合并，排除参考种子，宝箱与原生产出分开', () => {
  const flower = { id: 11, name: '白百合' };
  const source = [null, { flowers: [flower, flower], plants: [{ name: '种子', referenceOnly: true }] },
    { flowers: [flower], abundanceChest: [flower] }, { flowers: [{ name: '其他星域' }] }];
  const result = mapSpecialties([{ id: 1 }, { id: 2 }, { id: 4 }], id => source[id]);
  assert.deepEqual(result.map(group => group.key), ['flowers', 'abundanceChest']);
  assert.deepEqual(result.map(group => group.items.map(item => item.islandIds)), [[[1, 2]], [[2]]]);
  assert.deepEqual(mapSpecialties([], id => source[id]), []);
});

import { islandFacts } from '../../../src/lib/starsea-facts.ts';

test('生物特产精确匹配两种地区，不接受分区前缀，植物和品质独立', () => {
  const creatures = ['全地区', '星屿特产', '禾夏H83区星屿特产', '塔法T31区星屿特产', '沐雪季星屿特产']
    .map((region, id) => ({ id, region, codexStarScores: { rank: 2, dataRevision: 1 } }));
  const enrich = islandFacts({ creatures, gardening: { gathering: [], flowers: [], crops: [] } });
  for (const [themeRaw, tree] of [['银杏', '银杏树'], ['龙血树', '龙血树'], ['覆雪.迎客松', '迎客松']]) {
    const resources = { creatures: creatures.map(({ id }) => ({ id, name: String(id) })), plants: [{ id: 10, name: tree }, { id: 12, name: '花丛' }], abundanceChest: [{ id: 10, name: tree }] };
    enrich({ themeRaw, islandType: '特产岛1', resources });
    const groups = mapSpecialties([{ id: 8 }], () => resources);
    assert.deepEqual(groups[0].items.map(item => item.name), [tree, '1', '4']);
    assert.equal(groups[0].items[1].tier, 'purple');
    assert.equal(groups.find(group => group.key === 'creatures').items.length, 5);
    assert.equal(resources.abundanceChest[0].specialty, undefined);
  }
});
