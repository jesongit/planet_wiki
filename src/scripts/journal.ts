import type { load } from "@/lib/wiki";

export const labels: Record<string, string> = {
  creatures: "动物", cooking: "菜谱", furniture: "家具", appearance: "外观",
  "crop-variants": "作物变体", flowers: "花株", "achievement-tiers": "成就档位",
  affinity: "亲密度任务", codes: "兑换码", codex: "拾光收藏", gathering: "野外采集",
};
export interface Wish { kind: string; id: string; name: string; sub: string; href: string; icon: string; tags?: string[]; tagColors?: string[] }
type Journal = { collected: Record<string, string[]>; wishlist: Wish[]; craftBag: Record<string, number> };
const keys = { collected: "pp_wiki_collected", wishlist: "pp_wiki_wishlist", craftBag: "pp_wiki_craft_bag" };
export const state: Journal = { collected: {}, wishlist: [], craftBag: {} };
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
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("已复制到剪贴板");
  } catch {
    window.prompt("请手动复制以下文本", text);
  }
}

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function valid(field: keyof Journal, value: unknown) {
  if (field === "wishlist") return Array.isArray(value) && value.every(w => record(w)
    && ["id", "kind", "name", "sub", "href", "icon"].every(k => typeof w[k] === "string")
    && (w.tags === undefined || (Array.isArray(w.tags) && w.tags.every(t => typeof t === "string")))
    && (w.tagColors === undefined || (Array.isArray(w.tagColors) && w.tagColors.every(t => typeof t === "string")))
    && Object.hasOwn(labels, String(w.kind)) && /^\/[\w/-]*(?:#[\w%-]+)?$/.test(String(w.href))
    && !String(w.href).startsWith("//"));
  if (!record(value)) return false;
  if (field === "craftBag") return Object.entries(value).every(([id, qty]) =>
    /^\d+$/.test(id) && typeof qty === "number" && Number.isSafeInteger(qty) && qty > 0);
  return Object.entries(value).every(([k, ids]) => Object.hasOwn(labels, k) && Array.isArray(ids)
    && ids.every(id => typeof id === "string") && new Set(ids).size === ids.length);
}
const fields = Object.keys(keys) as (keyof Journal)[];
export function reload() {
  for (const field of fields) {
    try {
      const raw = localStorage.getItem(keys[field]);
      const value = raw === null ? (field === "wishlist" ? [] : {}) : JSON.parse(raw);
      if (valid(field, value)) Object.assign(state, { [field]: value });
    } catch { /* A disabled store still permits an in-memory journal. */ }
  }
}
reload();
export function save(field: keyof Journal) {
  let persisted = true;
  try { localStorage.setItem(keys[field], JSON.stringify(state[field])); }
  catch { persisted = false; }
  document.dispatchEvent(new Event("journalchange"));
  return persisted;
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

export function restore(raw: string) {
  const data = JSON.parse(raw);
  if (data?.version !== 3) throw Error("invalid backup");
  const backup: Journal = { collected: data.collected, wishlist: data.wishlist, craftBag: data.craftBag };
  if (!fields.every((field) => valid(field, backup[field]))) throw Error("invalid backup");
  commitJournal(backup);
}
export const collected = (kind: string, id: string) => state.collected[kind]?.includes(id) ?? false;

type Dataset = "creatures" | "cooking" | "furniture" | "appearance" | "gardening" | "neighbors" | "events" | "world" | "achievements";
const cache = new Map<Dataset, Promise<unknown>>();
export function dataset<K extends Dataset>(key: K): Promise<ReturnType<typeof load<K>>> {
  if (!cache.has(key)) cache.set(key, fetch("/data/" + key + ".json").then(r => {
    if (!r.ok) throw Error(key);
    return r.json();
  }).catch(error => { cache.delete(key); throw error; }));
  return cache.get(key)! as Promise<ReturnType<typeof load<K>>>;
}
