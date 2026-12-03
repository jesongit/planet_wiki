import type { load } from "@/lib/wiki";

export const labels: Record<string, string> = {
  creatures: "动物", cooking: "菜谱", furniture: "家具", appearance: "外观",
  "crop-variants": "作物变体", flowers: "花株", "achievement-tiers": "成就档位",
  affinity: "亲密度任务", codes: "兑换码",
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

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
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

export function restore(raw: string) {
  const data = JSON.parse(raw);
  if (data?.version !== 3 || !fields.every(k => valid(k, data[k]))) throw Error("invalid backup");
  const previous = fields.map(k => localStorage.getItem(keys[k]));
  let done = 0;
  try {
    for (const k of fields) {
      localStorage.setItem(keys[k], JSON.stringify(data[k]));
      done++;
    }
  } catch (error) {
    fields.slice(0, done).forEach((k, i) => {
      if (previous[i] === null) localStorage.removeItem(keys[k]);
      else localStorage.setItem(keys[k], previous[i]!);
    });
    throw error;
  }
  reload();
  document.dispatchEvent(new Event("journalchange"));
}
export const collected = (kind: string, id: string) => state.collected[kind]?.includes(id) ?? false;

type Dataset = "creatures" | "cooking" | "furniture" | "appearance" | "gardening" | "neighbors" | "guides" | "events" | "world" | "achievements";
const cache = new Map<Dataset, Promise<unknown>>();
export function dataset<K extends Dataset>(key: K): Promise<ReturnType<typeof load<K>>> {
  if (!cache.has(key)) cache.set(key, fetch("/data/" + key + ".json").then(r => {
    if (!r.ok) throw Error(key);
    return r.json();
  }).catch(error => { cache.delete(key); throw error; }));
  return cache.get(key)! as Promise<ReturnType<typeof load<K>>>;
}
