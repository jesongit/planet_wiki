import { reactive, toRaw } from "vue";
import {
  BackupError, CODE_PATTERN, CREATURE_STAR_LEVELS, JOURNAL_VERSION, REF_PATTERN, SHARE_CODE_LENGTH, TOKEN_PATTERN,
  labels, parseBackup, validJournalField, type CreatureStar, type Journal, type JournalBackup, type Wish,
} from "../../../../src/lib/journal-backup.ts";
import { decodeBackup, encodeBackup, importLinkValue } from "./journal-backup-codec.ts";
import { journalShareValue, postJournalShare } from "./market-api.ts";

export type { Wish };

const keys = {
  collected: "pp_wiki_collected",
  wishlist: "pp_wiki_wishlist",
  craftBag: "pp_wiki_craft_bag",
  creatureStars: "pp_wiki_creature_stars",
} satisfies Record<keyof Journal, string>;
const fields = Object.keys(keys) as (keyof Journal)[];

export const state = reactive<Journal>({ collected: {}, wishlist: [], craftBag: {}, creatureStars: {} });

export function reloadJournal() {
  for (const field of fields) {
    try {
      let value: unknown;
      // #ifdef H5
      const raw = window.localStorage.getItem(keys[field]);
      value = raw === null ? undefined : JSON.parse(raw);
      // #endif
      // #ifndef H5
      value = uni.getStorageSync(keys[field]) || undefined;
      // #endif
      value ??= field === "wishlist" ? [] : {};
      if (validJournalField(field, value)) Object.assign(state, { [field]: value });
    } catch {
      // 旧网页手账可能含有损坏的 JSON，或浏览器禁用了存储。
    }
  }
}

function save<K extends keyof Journal>(field: K, value: Journal[K]) {
  // #ifdef H5
  window.localStorage.setItem(keys[field], JSON.stringify(value));
  // #endif
  // #ifndef H5
  uni.setStorageSync(keys[field], toRaw(value));
  // #endif
}

function storedValue(field: keyof Journal) {
  // #ifdef H5
  return window.localStorage.getItem(keys[field]);
  // #endif
  // #ifndef H5
  return uni.getStorageSync(keys[field]);
  // #endif
}

function rollbackField(field: keyof Journal, previous: unknown) {
  const key = keys[field];
  // #ifdef H5
  if (previous === null) window.localStorage.removeItem(key);
  else window.localStorage.setItem(key, previous as string);
  // #endif
  // #ifndef H5
  if (previous === "") uni.removeStorageSync(key);
  else uni.setStorageSync(key, previous);
  // #endif
}

function commitJournal(changes: Partial<Journal>) {
  const changed = fields.filter(field => Object.prototype.hasOwnProperty.call(changes, field));
  const previous = changed.map(storedValue);
  let done = 0;
  try {
    for (const field of changed) {
      save(field, changes[field]!);
      done++;
    }
  } catch (error) {
    for (let index = done - 1; index >= 0; index--) rollbackField(changed[index], previous[index]);
    throw error;
  }
  Object.assign(state, changes);
}

export function restoreJournal({ collected, wishlist, craftBag, creatureStars }: JournalBackup) {
  try {
    commitJournal({ collected, wishlist, craftBag, creatureStars });
  } catch {
    throw new BackupError("无法写入手账，请检查存储权限和剩余空间");
  }
}

export function journalSnapshot(dataVersion?: string): JournalBackup {
  return { version: JOURNAL_VERSION, dataVersion, ...state };
}

function compare(label: string, before: Iterable<string>, after: Iterable<string>) {
  const current = new Set(before);
  const incoming = new Set(after);
  return {
    label, current: current.size, incoming: incoming.size,
    added: [...incoming].filter(id => !current.has(id)).length,
    removed: [...current].filter(id => !incoming.has(id)).length,
  };
}

export function summarizeBackup(current: Journal, incoming: JournalBackup) {
  const collections = Object.entries(labels).map(([kind, label]) =>
    compare(label, current.collected[kind] ?? [], incoming.collected[kind] ?? []));
  const atLevel = (journal: Journal, level: CreatureStar) => Object.keys(journal.creatureStars)
    .filter(id => journal.creatureStars[id] === level);
  const stars = CREATURE_STAR_LEVELS.map(level =>
    compare(`动物 ${level} 星`, atLevel(current, level), atLevel(incoming, level)));
  const wishKey = ({ kind, id }: Wish) => JSON.stringify([kind, id]);
  const details = ({ name, sub, href, icon, tags, tagColors }: Wish) => JSON.stringify([name, sub, href, icon, tags, tagColors]);
  const oldWishes = new Map(current.wishlist.map(wish => [wishKey(wish), details(wish)]));
  const wishlist = {
    ...compare("心愿单", oldWishes.keys(), incoming.wishlist.map(wishKey)),
    updated: incoming.wishlist.filter(wish => oldWishes.has(wishKey(wish)) && oldWishes.get(wishKey(wish)) !== details(wish)).length,
  };
  const quantities = [...new Set([...Object.keys(current.craftBag), ...Object.keys(incoming.craftBag)])]
    .map(id => ({ id, before: current.craftBag[id] ?? 0, after: incoming.craftBag[id] ?? 0 }))
    .filter(({ before, after }) => before !== after);
  const craftBag = {
    ...compare("制作清单", Object.keys(current.craftBag), Object.keys(incoming.craftBag)),
    updated: quantities.filter(({ before, after }) => before && after).length,
  };
  return { collections, stars, wishlist, craftBag, quantities };
}

export async function resolveShareInput(input: string) {
  const value = input.trim();
  if (value.startsWith("{") || value.startsWith("[")) return parseBackup(value);

  let token = value;
  if (/^https?:\/\//i.test(value)) {
    token = importLinkValue(value) ?? "";
  } else if (CODE_PATTERN.test(value) && (value.length === SHARE_CODE_LENGTH || !TOKEN_PATTERN.test(value))) {
    ({ token } = await journalShareValue({ code: value }));
  }
  if (REF_PATTERN.test(token)) ({ token } = await journalShareValue({ ref: token }));
  if (!TOKEN_PATTERN.test(token)) throw new BackupError("请输入有效的导入链接、分享码或 JSON 备份");
  return decodeBackup(token);
}

export async function createShareCode(backup: JournalBackup) {
  const { code } = await postJournalShare(await encodeBackup(backup));
  if (typeof code !== "string" || !CODE_PATTERN.test(code)) throw new BackupError("分享码服务返回了无效的分享码");
  return code;
}

export const isCollected = (kind: string, id: string | number) =>
  state.collected[kind]?.includes(String(id)) ?? false;

export interface CollectionAlias { kind: string; id: string | number }

export function toggleCollected(kind: string, id: string | number, trackCreatureStars = kind === "creatures", alias?: CollectionAlias) {
  const key = String(id);
  const ids = state.collected[kind] ?? [];
  const had = ids.includes(key) || (alias && isCollected(alias.kind, alias.id));
  const collected = { ...state.collected, [kind]: had ? ids.filter(value => value !== key) : [...ids, key] };
  if (alias && had && collected[alias.kind]) {
    collected[alias.kind] = collected[alias.kind].filter(value => value !== String(alias.id));
  }
  if (trackCreatureStars) {
    const stars = { ...state.creatureStars };
    if (had) delete stars[key];
    else stars[key] = 1;
    commitJournal({ creatureStars: stars, collected });
  } else {
    save("collected", collected);
    state.collected = collected;
  }
  return !had;
}

export const getCreatureStar = (id: string | number) => state.creatureStars[String(id)] ?? 0;

export function setCreatureStar(id: string | number, level: CreatureStar) {
  const stars = { ...state.creatureStars, [String(id)]: level };
  save("creatureStars", stars);
  state.creatureStars = stars;
}

export const isWishlisted = (kind: string, id: string | number) =>
  state.wishlist.some(wish => wish.kind === kind && wish.id === String(id));

export function toggleWishlist(wish: Wish) {
  const had = isWishlisted(wish.kind, wish.id);
  const wishlist = had ? state.wishlist.filter(entry => entry.kind !== wish.kind || entry.id !== wish.id) : [...state.wishlist, wish];
  save("wishlist", wishlist);
  state.wishlist = wishlist;
  return !had;
}

export const getCraftBagQty = (id: string | number) => state.craftBag[String(id)] ?? 0;

export function setCraftBagQty(id: string | number, qty: number) {
  const key = String(id);
  if (!/^\d+$/.test(key) || !Number.isSafeInteger(qty) || qty < 0) throw new RangeError("材料 ID 或数量无效");
  const craftBag = { ...state.craftBag };
  if (qty === 0) delete craftBag[key];
  else craftBag[key] = qty;
  save("craftBag", craftBag);
  state.craftBag = craftBag;
}
