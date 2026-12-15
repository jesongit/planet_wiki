import { reactive, toRaw } from "vue";
import {
  BackupError, CODE_PATTERN, COOKING_STAR_LEVELS, CREATURE_STAR_LEVELS, JOURNAL_VERSION, REF_PATTERN, SHARE_CODE_LENGTH, TOKEN_PATTERN,
  applyJournalBackup, effectiveCookingStar, effectiveCreatureStar, validJournalProfile, type JournalProfile,
  activeCollections, labels, parseBackup, validJournalField, type CookingStar, type CreatureStar, type Journal, type JournalBackup,
} from "../../../../src/lib/journal-backup.ts";
import { decodeBackup, encodeBackup, importLinkValue } from "./journal-backup-codec.ts";
import { journalShareValue, postJournalShare } from "./market-api.ts";

import { marketProfileKey } from "./market-profile.ts";

// 本机保留三星积分和独立焕彩表，v6 在导入导出边界转换为四星。
type LocalJournal = Journal & { radiantCreatures: Record<string, 4> };
const keys = {
  radiantCreatures: "pp_wiki_radiant_creatures",
  collected: "pp_wiki_collected",
  craftBag: "pp_wiki_craft_bag",
  creatureStars: "pp_wiki_creature_stars",
  cookingStars: "pp_wiki_cooking_stars",
} satisfies Record<keyof LocalJournal, string>;
const fields = Object.keys(keys) as (keyof LocalJournal)[];

export const state = reactive<LocalJournal>({ radiantCreatures: {}, collected: {}, craftBag: {}, creatureStars: {}, cookingStars: {} });
const membership = new Map<string, Set<string>>();

function collection(kind: string) {
  let ids = membership.get(kind);
  if (!ids) {
    ids = reactive(new Set<string>());
    membership.set(kind, ids);
  }
  return ids;
}

function updateField<K extends keyof LocalJournal>(field: K, value: LocalJournal[K]) {
  const current = state[field];
  const next = toRaw(value);
  for (const key of Object.keys(current)) {
    if (Object.prototype.hasOwnProperty.call(next, key)) continue;
    delete current[key];
    if (field === "collected") membership.get(key)?.clear();
  }
  for (const [key, entry] of Object.entries(next)) {
    const previous = toRaw(current[key]);
    if (previous === entry) continue;
    if (Array.isArray(entry)) {
      if (Array.isArray(previous) && previous.length === entry.length && previous.every((id, index) => id === entry[index])) continue;
      const ids = new Set<string>(entry);
      const marked = collection(key);
      for (const id of marked) if (!ids.has(id)) marked.delete(id);
      for (const id of ids) marked.add(id);
    }
    current[key] = entry;
  }
}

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
      if (field === "collected") value = activeCollections(value);
      if (field === "radiantCreatures") {
        if (value && typeof value === "object" && !Array.isArray(value) && Object.entries(value).every(
          ([id, level]) => /^[1-9]\d*$/.test(id) && level === 4)) updateField(field, value as LocalJournal["radiantCreatures"]);
      } else if (validJournalField(field, value)) updateField(field, value);
    } catch {
      // 旧网页手账可能含有损坏的 JSON，或浏览器禁用了存储。
    }
  }
}

function save<K extends keyof LocalJournal>(field: K, value: LocalJournal[K]) {
  // #ifdef H5
  window.localStorage.setItem(keys[field], JSON.stringify(toRaw(value)));
  // #endif
  // #ifndef H5
  uni.setStorageSync(keys[field], toRaw(value));
  // #endif
}

function storedValue(field: keyof LocalJournal) {
  // #ifdef H5
  return window.localStorage.getItem(keys[field]);
  // #endif
  // #ifndef H5
  return uni.getStorageSync(keys[field]);
  // #endif
}

function rollbackField(field: keyof LocalJournal, previous: unknown) {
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

function commitJournal(changes: Partial<LocalJournal>, profile?: JournalProfile) {
  const changed = fields.filter(field => Object.prototype.hasOwnProperty.call(changes, field));
  const previous = changed.map(storedValue);
  let done = 0;
  try {
    for (const field of changed) {
      save(field, changes[field]!);
      done++;
    }
    // 名片最后写入。失败时与图鉴、清单一起回滚，不改历史名片或市场管理凭证。
    if (profile) {
      // #ifdef H5
      window.localStorage.setItem(marketProfileKey, JSON.stringify(profile));
      // #endif
      // #ifndef H5
      uni.setStorageSync(marketProfileKey, { ...profile });
      // #endif
    }
  } catch (error) {
    for (let index = done - 1; index >= 0; index--) rollbackField(changed[index], previous[index]);
    throw error;
  }
  for (const field of changed) updateField(field, changes[field]!);
}

function exportedStars(journal: Journal & Partial<Pick<LocalJournal, "radiantCreatures">>) {
  const stars = { ...journal.creatureStars };
  for (const id of journal.collected.creatures ?? []) {
    if (stars[id] === 3 && journal.radiantCreatures?.[id] === 4) stars[id] = 4;
  }
  return stars;
}

export function journalSnapshot(dataVersion?: string, options: { profile?: JournalProfile; includeCraftBag?: boolean } = {}): JournalBackup {
  const snapshot: JournalBackup = {
    version: JOURNAL_VERSION, dataVersion, scope: Object.keys(labels),
    collected: { ...toRaw(state.collected) }, creatureStars: exportedStars(state), cookingStars: { ...state.cookingStars },
  };
  if (options.profile) {
    const { nick, starCode, uid } = options.profile;
    const profile = { nick: nick.trim(), starCode: starCode.trim(), uid: uid.trim() };
    if (!validJournalProfile(profile)) throw new BackupError("请核对昵称（1–16 字）、星空码（1–32 位字母、数字、- 或 _）和 UID（1–20 位数字）");
    snapshot.profile = profile;
  }
  if (options.includeCraftBag) snapshot.craftBag = { ...state.craftBag };
  // 仅迁移名片或制作清单时不允许空白手账清除接收方的进度。
  if ((snapshot.profile || snapshot.craftBag) && !Object.values(snapshot.collected).some(ids => ids.length)) {
    snapshot.scope = [];
    snapshot.collected = {};
    snapshot.creatureStars = {};
    snapshot.cookingStars = {};
  }
  return snapshot;
}

export function prepareJournalImport(backup: JournalBackup, mode: "merge" | "replace",
  options: { includeProfile?: boolean; includeCraftBag?: boolean } = {}) {
  const result = applyJournalBackup(journalSnapshot(), backup, mode);
  if (options.includeProfile && backup.profile) result.profile = { ...backup.profile };
  if (options.includeCraftBag && backup.craftBag) {
    const bag = { ...backup.craftBag };
    if (mode === "merge") for (const [id, qty] of Object.entries(state.craftBag)) bag[id] = Math.max(qty, bag[id] ?? 0);
    result.craftBag = bag;
  }
  return result;
}

export function restoreJournal(backup: JournalBackup) {
  const { collected, creatureStars, cookingStars } = applyJournalBackup(journalSnapshot(), backup, "replace");
  const radiantCreatures: LocalJournal["radiantCreatures"] = {};
  for (const id of collected.creatures ?? []) {
    if (creatureStars[id] !== 4) continue;
    radiantCreatures[id] = 4;
    creatureStars[id] = 3;
  }
  try {
    commitJournal({ collected, creatureStars, cookingStars, radiantCreatures,
      ...(backup.craftBag ? { craftBag: { ...backup.craftBag } } : {}) }, backup.profile);
  } catch {
    throw new BackupError("无法写入手账，请检查存储权限和剩余空间");
  }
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
  const beforeStars = exportedStars(current);
  const changes = { up: 0, down: 0, radiantBefore: 0, radiantAfter: 0 };
  const collections = Object.entries(labels).map(([kind, label]) =>
    compare(label, current.collected[kind] ?? [], incoming.collected[kind] ?? []));
  const stars = (["creatureStars", "cookingStars"] as const).flatMap(field => {
    const [label, levels] = field === "creatureStars" ? ["生物", [...CREATURE_STAR_LEVELS, 4]] : ["料理", COOKING_STAR_LEVELS];
    const before = field === "creatureStars" ? beforeStars : current[field];
    const kind = field === "creatureStars" ? "creatures" : "cooking";
    return levels.map(level => compare(field === "creatureStars" && level === 4 ? "生物焕彩" : label + " " + level + " 星",
      (current.collected[kind] ?? []).filter(id => (before[id] || 1) === level),
      (incoming.collected[kind] ?? []).filter(id => (incoming[field][id] || 1) === level)));
  });
  const progress = collections.reduce((sum, row) => ({
    label: sum.label, current: sum.current + row.current, incoming: sum.incoming + row.incoming,
    added: sum.added + row.added, removed: sum.removed + row.removed,
  }), { label: "标记进度", current: 0, incoming: 0, added: 0, removed: 0 });
  const starTotals = (kind: "creatures" | "cooking", label: string) => {
    const before = new Set(current.collected[kind]);
    const after = new Set(incoming.collected[kind]);
    const row = { label, current: 0, incoming: 0, added: 0, removed: 0 };
    for (const id of new Set([...before, ...after])) {
      const from = kind === "creatures" ? effectiveCreatureStar(before.has(id), beforeStars[id])
        : effectiveCookingStar(before.has(id), current.cookingStars[id]);
      const to = kind === "creatures" ? effectiveCreatureStar(after.has(id), incoming.creatureStars[id])
        : effectiveCookingStar(after.has(id), incoming.cookingStars[id]);
      if (from && to && to > from) changes.up++;
      if (from && to && to < from) changes.down++;
      if (kind === "creatures" && from === 4) changes.radiantBefore++;
      if (kind === "creatures" && to === 4) changes.radiantAfter++;
      row.current += from;
      row.incoming += to;
      row.added += Math.max(0, to - from);
      row.removed += Math.max(0, from - to);
    }
    return row;
  };
  return { collections, stars, changes, totals: [progress, starTotals("creatures", "生物星级（星）"), starTotals("cooking", "菜肴熟练度（星）")] };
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
  collection(kind).has(String(id));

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
  commitJournal({ collected: { ...toRaw(state.collected), [kind]: [...current] } });
}

function toggleEntryStar<K extends "creatureStars" | "cookingStars">(
  kind: "creatures" | "cooking", field: K, id: string | number, level: Journal[K][string],
) {
  const key = String(id);
  const current = toRaw(state.collected);
  const ids = current[kind] ?? [];
  const stars = { ...toRaw(state[field]) };
  const marked = ids.includes(key);
  const clearing = marked && (stars[key] || 1) === level;
  if (clearing) delete stars[key];
  else stars[key] = level;
  commitJournal({
    ...(!marked || clearing ? { collected: { ...current, [kind]: clearing ? ids.filter(value => value !== key) : [...ids, key] } } : {}),
    [field]: stars,
  });
}

export function creatureLevel(id: string | number) {
  const ordinary = effectiveCreatureStar(isCollected("creatures", id), state.creatureStars[id]);
  return ordinary === 3 && state.radiantCreatures[id] === 4 ? 4 : ordinary;
}

// 从单个收藏开关取消时，原子清除普通星级和独立保存的焕彩记录。
export function clearCreatureStar(id: string | number) {
  const collected = toRaw(state.collected);
  const creatureStars = { ...toRaw(state.creatureStars) };
  const radiantCreatures = { ...toRaw(state.radiantCreatures) };
  delete creatureStars[id];
  delete radiantCreatures[id];
  commitJournal({ creatureStars, radiantCreatures,
    collected: { ...collected, creatures: (collected.creatures ?? []).filter(key => key !== String(id)) } });
}

export function toggleCreatureStar(id: string | number, level: CreatureStar) {
  if (level !== 4 && !state.radiantCreatures[id]) return toggleEntryStar("creatures", "creatureStars", id, level);
  const radiantCreatures = { ...toRaw(state.radiantCreatures) };
  if (level === 4) radiantCreatures[id] = 4;
  else delete radiantCreatures[id];
  const collected = toRaw(state.collected);
  commitJournal({
    radiantCreatures,
    creatureStars: { ...toRaw(state.creatureStars), [id]: level === 4 ? 3 : level },
    ...(!isCollected("creatures", id) ? { collected: { ...collected, creatures: [...(collected.creatures ?? []), String(id)] } } : {}),
  });
}
export const toggleCookingStar = (id: string | number, level: CookingStar) => toggleEntryStar("cooking", "cookingStars", id, level);

export const getCraftBagQty = (id: string | number) => state.craftBag[String(id)] ?? 0;
export const clearCraftBag = () => commitJournal({ craftBag: {} });

export function setCraftBagQty(id: string | number, qty: number) {
  const key = String(id);
  if (!/^\d+$/.test(key) || !Number.isSafeInteger(qty) || qty < 0) throw new RangeError("材料 ID 或数量无效");
  const craftBag = { ...toRaw(state.craftBag) };
  if (qty === 0) delete craftBag[key];
  else craftBag[key] = qty;
  save("craftBag", craftBag);
  updateField("craftBag", craftBag);
}
