import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// 只把商店和奖励实际用到的外部编号编入客户端，旧版缓存无需补字段。
export function collectionIndex(root) {
  const load = name => JSON.parse(readFileSync(resolve(root, `public/data/${name}.json`), 'utf8'));
  const boxes = load('gift-boxes');
  const ids = new Set([
    ...load('shop').rows.map(row => row.itemId),
    ...load('tv-shopping').map(row => row.id),
    ...load('bazaar-shop').map(row => row.id),
    ...boxes.flatMap(box => box.rewards.map(row => row.id)),
    ...load('ground-designs').map(row => row.itemId).filter(Boolean),
  ]);
  const groups = {};
  function add(kind, id) {
    if (ids.delete(id)) (groups[kind] ??= []).push(id);
  }
  for (const row of load('furniture').items) {
    add('furniture', row.id);
    if (row.cardName) add('design-cards', row.cardId);
  }
  for (const row of load('appearance').items) add('appearance', row.id);
  for (const row of boxes) add('gift-boxes', row.id);
  for (const kind of ['actions', 'titles', 'avatars', 'building-blueprints', 'planet-decorations', 'creatures', 'cooking']) {
    for (const row of load(kind)) add(kind, row.id);
  }
  const codex = new Set(load('codex').filter(row => !row.homepageExclusion && ['materials', 'plants'].includes(row.category)).map(row => row.id));
  for (const row of load('gardening').gathering) add(codex.has(row.id) ? 'codex' : 'gathering', row.id);
  return groups;
}
