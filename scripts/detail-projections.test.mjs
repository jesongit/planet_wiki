import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateSync } from 'node:zlib';
import './build-wiki-data.mjs';
import map from '../public/data/starsea-map.json' with { type: 'json' };
import friends from '../public/data/field/friends.json' with { type: 'json' };
import { compactCreatures, compactNeighbors } from './detail-projections.mjs';
import {
  creatureDetail, creatureDisplayNumber, creatureListTags, creatureSpecs, filterCreatures, sortCreatures,
} from '../apps/uni/src/shared/creatures.ts';

const { buildVersionedModel } = await import('./wiki-data-model.mjs');
const { creatures, neighbors } = buildVersionedModel(map);

function projected(rows, compact) {
  const original = JSON.stringify(rows);
  const data = JSON.stringify(compact(rows));
  assert.equal(JSON.stringify(rows), original, '投影不能修改输入');
  assert.ok(Buffer.byteLength(data) < Buffer.byteLength(original) / 2);
  assert.ok(deflateSync(data).length < deflateSync(original).length / 2);
  const result = JSON.parse(data);
  assert.deepEqual(JSON.parse(JSON.stringify(compact(result))), result);
  assert.equal(result.length, rows.length);
  return result;
}

function compareFields(a, b, fields) {
  for (const key of fields) assert.deepEqual(a[key], b[key], key);
}

test('动物投影保留每条详情、关联顺序、收藏积分、图鉴和搜索条件', () => {
  const rows = projected(creatures, compactCreatures);
  const ids = entries => entries.map(entry => entry.id);
  const detail = (row, all) => {
    const { related, ...fields } = creatureDetail(row, all);
    return { ...fields, related: ids(related) };
  };
  for (const [i, row] of rows.entries()) {
    const full = creatures[i];
    compareFields(row, full, ['id', 'name', 'en', 'cat', 'icon', 'iconBig', 'desc', 'region', 'habitat', 'time',
      'weather', 'season', 'gallery', 'galleryReferencedItemId', 'exhibitionReused', 'inHomepageCodex', 'codexFacts']);
    compareFields(row, full, ['fishPrice', 'hasUses', 'hasAppraisal']);
    assert.deepEqual(row.codexStarScores?.totals, full.codexStarScores?.totals);
    assert.equal(row.codexStarScores?.rank, full.codexStarScores?.rank);
    assert.equal(creatureDisplayNumber(row), creatureDisplayNumber(full));
    assert.deepEqual(creatureListTags(row), creatureListTags(full));
    assert.deepEqual(creatureSpecs(row), creatureSpecs(full));
    assert.deepEqual(detail(row, rows), detail(full, creatures));
    assert.ok(!('clientEvidence' in row));
  }
  for (const keyword of ['锦鲤', 'Calico Koi', '41001', '001']) {
    assert.deepEqual(ids(filterCreatures(rows, { keyword })), ids(filterCreatures(creatures, { keyword })));
  }
  assert.deepEqual(ids(sortCreatures(rows, 'quality')), ids(sortCreatures(creatures, 'quality')));
});

test('友邻投影保留搜索、礼物和奖励链接、任务索引、故事、插图与偏好说明', () => {
  const rows = projected(neighbors, compactNeighbors);
  for (const [i, row] of rows.entries()) {
    const full = neighbors[i];
    compareFields(row, full, ['npcId', 'name', 'en', 'avatar', 'encounterArea', 'encounterIsland', 'quotes',
      'affinity', 'decorImage', 'stories', 'storyImages']);
    assert.equal(row.birthday?.month, full.birthday?.month);
    assert.equal(row.birthday?.day, full.birthday?.day);
    assert.ok(!('clientDetails' in row));
    const friend = friends.residents.find(entry => entry.npcId === row.npcId);
    assert.equal(row.letterCount, friend?.letters.length);
    assert.deepEqual(row.letters, friend?.letters ?? []);
    assert.equal(row.giftSource, friend?.giftSource);
    assert.equal(row.hasGiftPreference, Boolean(full.clientDetails?.gift_preference?.length || friend?.gifts?.length));
    if (row.npcId === 1005) {
      assert.equal(row.letterCount, 7);
      assert.equal(row.hasGiftPreference, true);
      assert.match(row.giftSource, /幻雪.*推导.*交叉核对/);
      assert.deepEqual(row.prefs.like.map(({ id, name }) => ({ id, name })), friend.gifts);
      assert.deepEqual(row.prefs.like.map(gift => gift.id).sort((a, b) => a - b), [1165, 1510, 60342, 2010060]);
    }
    for (const key of ['like', 'dislike']) {
      assert.equal(row.prefs[key].length, full.prefs[key].length);
      row.prefs[key].forEach((item, j) => compareFields(item, full.prefs[key][j], ['id', 'name', 'href', 'icon']));
    }
    assert.equal(row.rewards.length, full.rewards.length);
    row.rewards.forEach((item, j) => compareFields(item, full.rewards[j], ['itemId', 'itemName', 'sourceText', 'kind', 'href', 'icon']));
    const texts = entries => entries?.map(item => item.text);
    for (const key of ['specialAbilities', 'foodCropComments']) assert.deepEqual(texts(row[key]), texts(full[key]));
    assert.equal(row.decor.length, full.decor.length);
    row.decor.forEach((order, j) => {
      compareFields(order, full.decor[j], ['id', 'title', 'diff', 'request', 'hint']);
      assert.deepEqual(texts(order.reqs), texts(full.decor[j].reqs));
    });
  }
  const variants = [undefined, { gift_preference: [] }, { gift_preference: [{}] }];
  assert.deepEqual(compactNeighbors(variants.map(clientDetails => ({ ...neighbors[0], clientDetails })))
    .map(row => row.hasGiftPreference), [false, false, true]);
});
