import type { load } from "@/lib/wiki";
import type { SupplementalCatalogKind } from "../lib/supplemental-catalogs";
import { BackupError, activeCollections, validJournalField, type Journal, type JournalBackup } from "../lib/journal-backup";

export { labels } from "../lib/journal-backup";
const keys = {
  collected: "pp_wiki_collected", craftBag: "pp_wiki_craft_bag",
  creatureStars: "pp_wiki_creature_stars", cookingStars: "pp_wiki_cooking_stars",
} satisfies Record<keyof Journal, string>;
export const state: Journal = { collected: {}, craftBag: {}, creatureStars: {}, cookingStars: {} };
export const all = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(selector));
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
export function button(text: string, click: () => void) {
  const node = el("button", text);
  node.type = "button";
  node.onclick = click;
  return node;
}
let timer: number;
export function toast(text: string) {
  const node = document.querySelector<HTMLElement>(".toast")!;
  (document.querySelector("dialog[open] .journal-panel") || document.body).append(node);
  node.textContent = text;
  node.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => { node.hidden = true; }, 2200);
}
export async function copy(text: string | Promise<string>) {
  try {
    if (typeof text !== "string" && typeof ClipboardItem === "function" && navigator.clipboard?.write) {
      const blob = text.then(value => new Blob([value], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    } else {
      await navigator.clipboard.writeText(await text);
    }
    toast("已复制到剪贴板");
  } catch {
    window.prompt("请手动复制以下文本", await text);
  }
}

const fields = Object.keys(keys) as (keyof Journal)[];
export function reload() {
  for (const field of fields) {
    try {
      const raw = localStorage.getItem(keys[field]);
      const stored = raw === null ? {} : JSON.parse(raw);
      const value = field === "collected" ? activeCollections(stored) : stored;
      if (validJournalField(field, value)) Object.assign(state, { [field]: value });
    } catch { /* A disabled store still permits an in-memory journal. */ }
  }
}
reload();
export function save(...changed: (keyof Journal)[]) {
  try {
    commitJournal(Object.fromEntries(changed.map(field => [field, state[field]])));
    return true;
  } catch {
    document.dispatchEvent(new Event("journalchange"));
    return false;
  }
}
export function quantity(id: string, qty: number) {
  if (qty > 0) state.craftBag[id] = qty;
  else delete state.craftBag[id];
  return save("craftBag");
}

function commitJournal(changes: Partial<Journal>) {
  const changed = fields.filter((field) => Object.hasOwn(changes, field));
  const values = changed.map((field) => JSON.stringify(changes[field]));
  const previous = changed.map((field) => localStorage.getItem(keys[field]));
  let done = 0;
  try {
    for (const [index, field] of changed.entries()) {
      localStorage.setItem(keys[field], values[index]);
      done++;
    }
  } catch (error) {
    for (let index = done - 1; index >= 0; index--) {
      const key = keys[changed[index]];
      if (previous[index] === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous[index]!);
    }
    throw error;
  }
  Object.assign(state, changes);
  document.dispatchEvent(new Event("journalchange"));
}

export function restore({ collected, creatureStars, cookingStars }: JournalBackup) {
  try {
    commitJournal({ collected, creatureStars, cookingStars });
  } catch {
    throw new BackupError("无法写入手账，请检查浏览器存储权限和剩余空间");
  }
}
export const collected = (kind: string, id: string) => state.collected[kind]?.includes(id) ?? false;

type Dataset = "creatures" | "cooking" | "furniture" | "appearance" | "gardening" | "neighbors" | "events" | "world" | "starsea-travel" | "achievements" | "bazaar-shop" | "actions" | SupplementalCatalogKind;
const cache = new Map<Dataset, Promise<unknown>>();
export function dataset<K extends Dataset>(key: K): Promise<ReturnType<typeof load<K>>> {
  if (!cache.has(key)) cache.set(key, fetch("/data/" + key + ".json").then(r => {
    if (!r.ok) throw Error(key);
    return r.json();
  }).catch(error => { cache.delete(key); throw error; }));
  return cache.get(key)! as Promise<ReturnType<typeof load<K>>>;
}
