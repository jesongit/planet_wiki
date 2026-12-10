import { reactive, toRaw } from "vue";
import {
  BackupError, CODE_PATTERN, COOKING_STAR_LEVELS, CREATURE_STAR_LEVELS, JOURNAL_VERSION, REF_PATTERN, SHARE_CODE_LENGTH, TOKEN_PATTERN,
  labels, parseBackup, validJournalField, type CookingStar, type CreatureStar, type Journal, type JournalBackup,
} from "../../../../src/lib/journal-backup.ts";
import { decodeBackup, encodeBackup, importLinkValue } from "./journal-backup-codec.ts";
import { journalShareValue, postJournalShare } from "./market-api.ts";

export interface Wish {
  kind: string;
  id: string;
  name: string;
  href: string;
  sub?: string;
  icon?: string;
  tags?: string[];
  tagColors?: string[];
}

const keys = {
  collected: "pp_wiki_collected",
  craftBag: "pp_wiki_craft_bag",
  creatureStars: "pp_wiki_creature_stars",
  cookingStars: "pp_wiki_cooking_stars",
} satisfies Record<keyof Journal, string>;
const fields = Object.keys(keys) as (keyof Journal)[];

export const state = reactive<Journal & { wishlist: Wish[] }>({ collected: {}, wishlist: [], craftBag: {}, creatureStars: {}, cookingStars: {} });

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
      value ??= {};
      if (validJournalField(field, value)) Object.assign(state, { [field]: value });
    } catch {
      // 旧网页手账可能含有损坏的 JSON，或浏览器禁用了存储。
    }
  }
  // #ifdef H5
  try {
    const wishes = window.localStorage.getItem("pp_wiki_wishlist");
    state.wishlist = wishes ? JSON.parse(wishes) : [];
  } catch { state.wishlist = []; }
  // #endif
  // #ifndef H5
  state.wishlist = uni.getStorageSync("pp_wiki_wishlist") || [];
  // #endif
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

export function restoreJournal({ collected, creatureStars, cookingStars }: JournalBackup) {
  try {
    commitJournal({ collected, creatureStars, cookingStars });
  } catch {
    throw new BackupError("无法写入手账，请检查存储权限和剩余空间");
  }
}

export function journalSnapshot(dataVersion?: string): JournalBackup {
  const { collected, creatureStars, cookingStars } = state;
  return { version: JOURNAL_VERSION, dataVersion, collected, creatureStars, cookingStars };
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
  const stars = (["creatureStars", "cookingStars"] as const).flatMap(field => {
    const [label, levels] = field === "creatureStars" ? ["生物", CREATURE_STAR_LEVELS] : ["料理", COOKING_STAR_LEVELS];
    return levels.map(level => compare(label + " " + level + " 星",
      Object.keys(current[field]).filter(id => current[field][id] === level),
      Object.keys(incoming[field]).filter(id => incoming[field][id] === level)));
  });
  return { collections, stars };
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
  const collected = { ...toRaw(state.collected), [kind]: had ? ids.filter(value => value !== key) : [...ids, key] };
  if (alias && had && collected[alias.kind]) {
    collected[alias.kind] = collected[alias.kind].filter(value => value !== String(alias.id));
  }
  const field = trackCreatureStars ? "creatureStars" : kind === "cooking" ? "cookingStars" : undefined;
  if (field) {
    const stars = { ...state[field] };
    if (had) delete stars[key];
    else stars[key] = 1;
    commitJournal({ [field]: stars, collected });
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

export function setCookingStar(id: string | number, level: CookingStar) {
  const key = String(id);
  const current = toRaw(state.collected);
  const ids = current.cooking ?? [];
  commitJournal({
    collected: { ...current, cooking: ids.includes(key) ? ids : [...ids, key] },
    cookingStars: { ...state.cookingStars, [key]: level },
  });
}

export const isWishlisted = (kind: string, id: string | number) =>
  state.wishlist.some(wish => wish.kind === kind && wish.id === String(id));

export function toggleWishlist(wish: Wish) {
  const had = isWishlisted(wish.kind, wish.id);
  const wishlist = had ? state.wishlist.filter(entry => entry.kind !== wish.kind || entry.id !== wish.id) : [...state.wishlist, wish];
  // #ifdef H5
  window.localStorage.setItem("pp_wiki_wishlist", JSON.stringify(wishlist));
  // #endif
  // #ifndef H5
  uni.setStorageSync("pp_wiki_wishlist", wishlist);
  // #endif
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
