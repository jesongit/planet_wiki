import { isCollected, toggleCollected, type CollectionAlias } from './journal';

declare const __ITEM_COLLECTIONS__: Record<string, number[]>;
const kinds = new Map<number, string>();
for (const [kind, ids] of Object.entries(__ITEM_COLLECTIONS__)) {
  for (const id of ids) kinds.set(id, kind);
}

export interface ItemMark extends CollectionAlias { alias?: CollectionAlias }

export function itemMark(id: number): ItemMark {
  const kind = kinds.get(id) ?? 'items';
  if (kind === 'codex' || kind === 'gathering') {
    return { kind, id, alias: { kind: kind === 'codex' ? 'gathering' : 'codex', id } };
  }
  return { kind, id };
}

export function marked({ kind, id, alias }: ItemMark) {
  return isCollected(kind, id) || Boolean(alias && isCollected(alias.kind, alias.id));
}

export function toggleMark({ kind, id, alias }: ItemMark) {
  toggleCollected(kind, id, alias);
}
