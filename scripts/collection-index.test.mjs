import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectionIndex } from '../apps/uni/scripts/collection-index.mjs';
import { JOURNAL_VERSION, parseBackup } from '../src/lib/journal-backup.ts';

const load = name => JSON.parse(readFileSync(`public/data/${name}.json`, 'utf8'));

test('商品、印花和礼包奖励按物品编号关联原图鉴', () => {
  const groups = collectionIndex('.');
  const items = new Map();
  for (const [kind, ids] of Object.entries(groups)) for (const id of ids) {
    assert.ok(!items.has(id));
    items.set(id, kind);
  }
  const references = [
    ...load('shop').rows.map(row => row.itemId), ...load('tv-shopping').map(row => row.id),
    ...load('bazaar-shop').map(row => row.id), ...load('gift-boxes').flatMap(box => box.rewards.map(row => row.id)),
  ];
  const catalog = new Set(references);
  for (const kind of ['appearance', 'furniture', 'actions', 'titles', 'gift-boxes', 'cooking']) {
    const rows = load(kind);
    for (const { id } of rows.items ?? rows) if (catalog.has(id)) assert.equal(items.get(id), kind);
  }
  for (const { itemId } of load('ground-designs')) if (itemId) assert.equal(items.get(itemId), 'furniture');
  for (const { cardId } of load('furniture').items) if (cardId && catalog.has(cardId)) assert.equal(items.get(cardId), 'design-cards');
});

test('新增标记与旧版手账可同时恢复', () => {
  const collected = { appearance: ['60457'], 'gift-boxes': ['22009'], 'ground-designs': ['ground-1'],
    avatars: ['75001'], 'building-blueprints': ['29000'], 'planet-decorations': ['201000'], items: ['30212'] };
  const backup = { version: JOURNAL_VERSION, collected, creatureStars: {}, cookingStars: {} };
  assert.deepEqual(parseBackup(JSON.stringify(backup)).collected, collected);
});
