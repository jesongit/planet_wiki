import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { buildWikiData } from '../../../scripts/build-wiki-data.mjs';
import { compactCreatures, compactNeighbors } from '../../../scripts/detail-projections.mjs';
import { candidateHref } from '../../../src/components/appraisal/candidate.ts';

const out = mkdtempSync(join(tmpdir(), 'field-projections-'));
const files = {};
try {
  await buildWikiData(out, 0, { versionOnly: true, onVersion({ manifest, contents }) {
    for (const [key, path] of Object.entries(manifest.files)) if (!Array.isArray(path)) files[key] = JSON.parse(contents.get(path));
  } });
} finally { rmSync(out, { recursive: true, force: true }); }

test('动物按物品 ID 区分基础售价、有效用途、鉴定，换季仅复用常规首页摘要', () => {
  const { fishPrices } = files.fieldEconomy;
  assert.equal(files.creatures.filter(row => row.fishPrice != null).length, 139);
  for (const row of files.creatures) {
    assert.equal(row.fishPrice, fishPrices[row.id]);
    assert.equal(row.hasUses, ![48004, 48005].includes(row.id) && Object.hasOwn(files.fieldUses.items, row.id));
    assert.equal(!!row.hasAppraisal, candidateHref(row.id) === `/creatures/${row.id}/`);
  }
  const { calendar, creatures, leaving } = files.fieldSeason;
  assert.deepEqual(files.home.seasonPreview.calendar, calendar);
  for (const [season, ids] of Object.entries(leaving)) assert.deepEqual(files.home.seasonPreview.leaving[season],
    ids.filter(id => creatures.some(row => row.id === id && !row.s1)));
  assert.equal(files.home.seasonPreview.leaving['夏季'].length, 46);
});

test('详情按 npcId 保留 144 封原信，缺少新字段时不伪造内容', () => {
  assert.equal(files.neighbors.flatMap(row => row.letters ?? []).length, 144);
  for (const row of files.neighbors) assert.deepEqual(row.letters, files.fieldFriends.residents.find(r => r.npcId === row.npcId)?.letters ?? []);
  assert.deepEqual(files.neighbors.find(row => row.npcId === 1014).letters, []);
  const { letters, ...old } = files.neighbors.find(row => row.npcId === 1005);
  assert.equal(letters.length, 7);
  assert.equal(compactNeighbors([old])[0].letters, undefined);
  const legacy = compactCreatures([{ id: 41001 }])[0];
  for (const key of ['fishPrice', 'hasUses', 'hasAppraisal']) assert.equal(legacy[key], undefined);
});

test('星屿按岛和物品 ID 复用全部 610 个动物、134 项资源，独立标记参考图种子', () => {
  const { islands, landing } = files.starseaTravel;
  const item = ({ id, name }) => ({ id, name });
  assert.deepEqual(landing, files.fieldIslets.landing);
  assert.equal(islands.length, 85);
  let creatures = 0, resources = 0, extras = 0;
  for (const island of islands) {
    const source = files.fieldIslets.islands.find(a => a.id === island.id);
    assert.equal(island.name, source.name);
    assert.deepEqual(island.islet, { weights: source.weights });
    const animals = island.resources.creatures ?? [];
    const all = ['flowers', 'plants', 'other'].flatMap(key => island.resources[key] ?? []);
    const matches = all.filter(r => !r.referenceOnly);
    assert.deepEqual(animals.map(item), source.creatures);
    assert.deepEqual(matches.map(item), source.resources);
    creatures += animals.length;
    resources += matches.length;
    extras += all.length - matches.length;
  }
  assert.deepEqual([creatures, resources, extras], [610, 134, 5]);
});

test('奇季仅向三个指定任务章节投影相关角色，首页章节无纪念礼数据', () => {
  const { season } = files.world;
  const source = files.fieldSouvenirs;
  assert.equal(source.season, season.name);
  assert.deepEqual(season.souvenirs, { season: source.season, currency: { name: source.currency.name }, totalCost: 342 });
  const chapters = season.chapters.filter(c => c.souvenir);
  assert.deepEqual(chapters.map(c => [c.id, c.souvenir.npcId]), [[100102, 12], [100201, 1019], [100202, 1008]]);
  for (const chapter of chapters) {
    const route = source.routes.find(r => r.npcId === chapter.souvenir.npcId);
    assert.ok(chapter.questTitles.some(t => t.title.includes(route.name)));
    assert.deepEqual(chapter.souvenir, { npcId: route.npcId, name: route.name, totalCost: route.totalCost, levelCount: route.levels.length });
  }
  assert.ok(!('souvenirs' in files.home.season));
  assert.ok(files.home.season.chapters.every(row => !('souvenir' in row)));
});

test('兑换池以套装类型与 ID 联合关联，核算微信启动数据压缩增量', () => {
  const compressed = data => deflateRawSync(JSON.stringify(data), { level: 9 }).toString('base64').length;
  const travel = structuredClone(files.starseaTravel);
  delete travel.landing;
  for (const island of travel.islands) {
    delete island.islet;
    for (const key of ['flowers','plants','other']) for (const item of island.resources[key] ?? []) delete item.referenceOnly;
  }
  let delta = compressed(files.starseaTravel) - compressed(travel);
  for (const kind of ['appearance', 'furniture']) {
    const sets = files[kind + 'Sets'];
    const pools = files.fieldVoyage.pools.filter(pool => pool.kind === kind);
    assert.equal(sets.filter(s => s.exchangePoolId).length, pools.length);
    for (const row of sets) assert.equal(row.exchangePoolId, pools.find(p => p.setId === row.id)?.poolId);
    delta += compressed(sets) - compressed(sets.map(({ exchangePoolId, ...set }) => set));
  }
  console.log(`星屿和套装主包压缩数据增量 ${delta} B`);
  assert.ok(delta < 1024);
});
