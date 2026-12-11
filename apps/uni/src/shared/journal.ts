import { reactive, toRaw } from "vue";
import {
  BackupError, CODE_PATTERN, COOKING_STAR_LEVELS, CREATURE_STAR_LEVELS, JOURNAL_VERSION, REF_PATTERN, SHARE_CODE_LENGTH, TOKEN_PATTERN,
  labels, parseBackup, validJournalField, type CookingStar, type CreatureStar, type Journal, type JournalBackup,
} from "../../../../src/lib/journal-backup.ts";
import { decodeBackup, encodeBackup, importLinkValue } from "./journal-backup-codec.ts";
import { journalShareValue, postJournalShare } from "./market-api.ts";

const keys = {
  collected: "pp_wiki_collected",
  craftBag: "pp_wiki_craft_bag",
  creatureStars: "pp_wiki_creature_stars",
  cookingStars: "pp_wiki_cooking_stars",
} satisfies Record<keyof Journal, string>;
const fields = Object.keys(keys) as (keyof Journal)[];

export const state = reactive<Journal>({ collected: {}, craftBag: {}, creatureStars: {}, cookingStars: {} });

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

export function toggleCatalogSet(kind: "furniture" | "appearance", itemIds: number[]) {
  const set = new Set(itemIds.map(String));
  const current = state.collected[kind] ?? [];
  const changed = [...set].filter(id => !current.includes(id)).length;
  const clear = changed === 0;
  const ids = clear
    ? current.filter(id => !set.has(id)) : [...new Set([...current, ...set])];
  commitJournal({ collected: { ...toRaw(state.collected), [kind]: ids } });
  return { clear, changed };
}

export function toggleCollected(kind: string, id: string | number, alias?: CollectionAlias) {
  const key = String(id);
  const ids = state.collected[kind] ?? [];
  const had = ids.includes(key) || (alias && isCollected(alias.kind, alias.id));
  const collected = { ...toRaw(state.collected), [kind]: had ? ids.filter(value => value !== key) : [...ids, key] };
  if (alias && had && collected[alias.kind]) {
    collected[alias.kind] = collected[alias.kind].filter(value => value !== String(alias.id));
  }
  commitJournal({ collected });
  return !had;
}

export function toggleAchievementTier(id: number, levels: number[], selected: number) {
  const kind = "achievement-tiers";
  const current = new Set(state.collected[kind]);
  const clearing = current.has(`${id}-${selected}`);
  for (const level of levels) {
    if (clearing && level >= selected) current.delete(`${id}-${level}`);
    if (!clearing && level <= selected) current.add(`${id}-${level}`);
  }
  commitJournal({ collected: { ...state.collected, [kind]: [...current] } });
}

function toggleEntryStar<K extends "creatureStars" | "cookingStars">(
  kind: "creatures" | "cooking", field: K, id: string | number, level: Journal[K][string],
) {
  const key = String(id);
  const current = toRaw(state.collected);
  const ids = current[kind] ?? [];
  const stars = { ...state[field] };
  const marked = ids.includes(key);
  const clearing = marked && (stars[key] || 1) === level;
  if (clearing) delete stars[key];
  else stars[key] = level;
  commitJournal({
    collected: { ...current, [kind]: clearing ? ids.filter(value => value !== key) : marked ? ids : [...ids, key] },
    [field]: stars,
  });
}

export const toggleCreatureStar = (id: string | number, level: CreatureStar) => toggleEntryStar("creatures", "creatureStars", id, level);
export const toggleCookingStar = (id: string | number, level: CookingStar) => toggleEntryStar("cooking", "cookingStars", id, level);

export const getCraftBagQty = (id: string | number) => state.craftBag[String(id)] ?? 0;
export const clearCraftBag = () => commitJournal({ craftBag: {} });

export function setCraftBagQty(id: string | number, qty: number) {
  const key = String(id);
  if (!/^\d+$/.test(key) || !Number.isSafeInteger(qty) || qty < 0) throw new RangeError("材料 ID 或数量无效");
  const craftBag = { ...state.craftBag };
  if (qty === 0) delete craftBag[key];
  else craftBag[key] = qty;
  save("craftBag", craftBag);
  state.craftBag = craftBag;
}
