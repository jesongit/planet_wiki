// 互助频道（今日菜价 / 格连商店）前端共用模块。
import type { MarketCatalog } from "@/lib/market-catalog";
import { itemQuality, type IconTier } from "../lib/catalog-quality";
import type { ConsignmentInput } from "../lib/consignment";
import { isShopPage } from "../lib/shop-page-shape";
import { nameSearchQuery, searchQuery } from "./search-query";
import { shareListingText } from "../lib/market-share-text";
import { copyShareText } from "./share-text";
import { cropPeriod, shopPeriod } from "../../functions/_lib/period.ts";
import type { ShopPage } from "../../functions/_lib/types.ts";

export type { MarketCatalog, ShopPage };

// ---------- 接口契约（docs/mutual-market-sync-design.md §4.4） ----------
export interface Publisher {
  nick: string;
  starCode: string;
  uid: string;
}
interface MarketEntry {
  updatedAt: number;
  likes: number;
  reports: number;
}
export interface CropPost {
  id: string;
  period: string;
  createdAt: number;
  updatedAt: number;
  profile: Publisher;
  entries: (MarketEntry & { cropId: number; price: number })[];
}
export interface ShopPost {
  id: string;
  period: string;
  createdAt: number;
  updatedAt: number;
  profile: Publisher;
  items: (MarketEntry & { itemId: number; inside?: boolean })[];
}
export interface MarketState {
  now: string;
  crop: { period: string; resetAt: string };
  shop: { period: string; resetAt: string };
}
export interface MarketTotals {
  items: number;
  posts: number;
}
export interface MarketResponse<Post> {
  now: string;
  period: string;
  resetAt: string;
  posts: Post[];
  totals?: MarketTotals;
}

// ---------- 校验上限（docs/mutual-market-plan.md §3.5） ----------
export const LIMITS = {
  nickLength: 16,
  cropEntries: 60,
  shopItems: 30,
} as const;

const PROFILE_KEY = "pp_wiki_market_profile";
/** 身份填写历史（§6.1-3）：数组，按身份键去重，最近在前，最多 HISTORY_MAX 条 */
const HISTORY_KEY = "pp_wiki_market_profiles";
const HISTORY_MAX = 12;

// ---------- 本地存储（隐私模式下读写都可能抛错，统一包 try/catch） ----------

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 存不了就只在内存里用 */
  }
}

export function readProfile(): Publisher {
  const raw = readJson<Partial<Publisher>>(PROFILE_KEY, {});
  return normalizeProfile({
    nick: typeof raw.nick === "string" ? raw.nick : "",
    starCode: typeof raw.starCode === "string" ? raw.starCode : "",
    uid: typeof raw.uid === "string" ? raw.uid : "",
  });
}
export function writeProfile(profile: Publisher) {
  writeJson(PROFILE_KEY, normalizeProfile(profile));
  rememberProfile(profile);
}

// ---------- 身份填写历史（§6.1-3） ----------

export function readHistory(): Publisher[] {
  // 数组不能走 readJson（它会和默认值做对象合并），单独读
  let raw: unknown = [];
  try {
    const text = localStorage.getItem(HISTORY_KEY);
    if (text) raw = JSON.parse(text);
  } catch {
    raw = [];
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Publisher[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== "object") continue;
    const p = normalizeProfile({
      nick: typeof (item as Partial<Publisher>).nick === "string" ? (item as Partial<Publisher>).nick! : "",
      starCode: typeof (item as Partial<Publisher>).starCode === "string" ? (item as Partial<Publisher>).starCode! : "",
      uid: typeof (item as Partial<Publisher>).uid === "string" ? (item as Partial<Publisher>).uid! : "",
    });
    // 缺身份（星空码、UID 都没有）的脏数据直接丢掉
    const key = identityKey(p);
    if (p.starCode + p.uid === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out.slice(0, HISTORY_MAX);
}

/** 发布成功后调用：把当前身份写到历史最前（同一身份只留一条），最多 12 条。 */
export function rememberProfile(profile: Publisher) {
  const p = normalizeProfile(profile);
  if (!p.starCode && !p.uid) return;
  const key = identityKey(p);
  writeJson(HISTORY_KEY, [p, ...readHistory().filter((item) => identityKey(item) !== key)].slice(0, HISTORY_MAX));
}

export function forgetProfile(profile: Publisher) {
  const key = identityKey(profile);
  writeJson(HISTORY_KEY, readHistory().filter((item) => identityKey(item) !== key));
}

/** 历史标签文字：`昵称 UID`；没有昵称只显示 UID，只有星空码时显示星空码。 */
export function historyLabel(profile: Publisher) {
  return [profile.nick, profile.uid || profile.starCode].filter(Boolean).join(" ");
}

/** 渲染「历史填写」行：没有历史时整行隐藏。点标签填入三格（onPick），点右侧 ✕ 删除该条。 */
export function renderProfileHistory(box: HTMLElement | null, onPick: (profile: Publisher) => void) {
  if (!box) return;
  const list = box.querySelector<HTMLElement>("[data-profile-history-list]");
  if (!list) return;
  const history = readHistory();
  box.hidden = history.length === 0;
  list.replaceChildren();
  for (const p of history) {
    const item = el("span", "market-history-item");
    const label = historyLabel(p);
    const pick = el("button", "market-history-tag", label);
    pick.type = "button";
    pick.title = "填入这个身份";
    pick.addEventListener("click", () => onPick(p));
    const remove = el("button", "market-history-remove", "✕");
    remove.type = "button";
    remove.setAttribute("aria-label", `删除历史记录 ${label}`);
    remove.title = "删除这条历史";
    remove.addEventListener("click", () => {
      forgetProfile(p);
      renderProfileHistory(box, onPick);
    });
    item.append(pick, remove);
    list.append(item);
  }
}
// ---------- 身份整理与预检（§3.3） ----------
/** 去首尾空白、剔除控制字符；星空码与 UID 顺带去掉空白。 */
export function normalizeProfile(raw: Publisher): Publisher {
  const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return {
    nick: clean(raw.nick ?? ""),
    starCode: clean(raw.starCode ?? "").replace(/\s+/g, ""),
    uid: clean(raw.uid ?? "").replace(/\s+/g, ""),
  };
}

/** 返回可直接展示的错误文案；通过时返回 null。 */
export function validateProfile(profile: Publisher): { field: "nick" | "starCode" | "uid"; message: string } | null {
  const p = normalizeProfile(profile);
  if ([...p.nick].length > LIMITS.nickLength) return { field: "nick", message: `昵称最多 ${LIMITS.nickLength} 个字` };
  if (p.starCode && !/^[A-Za-z0-9_-]{1,32}$/.test(p.starCode)) {
    return { field: "starCode", message: "星空码只能是 1–32 位字母、数字、- 或 _" };
  }
  if (p.uid && !/^\d{1,20}$/.test(p.uid)) return { field: "uid", message: "UID 只能是 1–20 位数字" };
  if (!p.starCode && !p.uid) return { field: "uid", message: "星空码和 UID 至少填一个，方便谷民找到你" };
  return null;
}

/** 是否缺身份（星空码、UID 都为空）：用于输入过程中的行内提示。 */
export function profileMissingIdentity(profile: Publisher) {
  const p = normalizeProfile(profile);
  return !p.starCode && !p.uid;
}
export const MISSING_IDENTITY_TEXT = "星空码和 UID 至少填一个，方便谷民找到你";

export function displayNick(profile: Publisher) {
  return profile.nick?.trim() || "神秘谷民";
}
/** 身份键（§3.4，与服务端一致）：UID 优先，没有 UID 时用小写星空码。两条记录身份键相同即视为同一发布人。 */
export function identityKey(profile: Publisher) {
  const p = normalizeProfile(profile);
  return p.uid ? `u:${p.uid}` : `s:${p.starCode.toLowerCase()}`;
}

/** 三格身份输入的读写与行内提示。 */
export function initProfile(root: HTMLElement | null, onChange?: (profile: Publisher) => void) {
  const nick = root?.querySelector<HTMLInputElement>('[data-profile-field="nick"]');
  const starCode = root?.querySelector<HTMLInputElement>('[data-profile-field="starCode"]');
  const uid = root?.querySelector<HTMLInputElement>('[data-profile-field="uid"]');
  const hint = root?.querySelector<HTMLElement>("[data-profile-hint]");

  const get = (): Publisher => normalizeProfile({ nick: nick?.value ?? "", starCode: starCode?.value ?? "", uid: uid?.value ?? "" });
  const sameProfile = (left: Publisher, right: Publisher) =>
    left.nick === right.nick && left.starCode === right.starCode && left.uid === right.uid;
  let lastSaved: Publisher | undefined;
  const show = (text: string, field?: "nick" | "starCode" | "uid") => {
    if (hint) {
      hint.textContent = text;
      hint.hidden = !text;
    }
    for (const [node, name] of [[nick, "nick"], [starCode, "starCode"], [uid, "uid"]] as const) {
      node?.classList.toggle("is-invalid", name === field);
    }
  };
  const fill = (profile: Publisher) => {
    if (nick) nick.value = profile.nick ?? "";
    if (starCode) starCode.value = profile.starCode ?? "";
    if (uid) uid.value = profile.uid ?? "";
    show("");
  };
  const sync = () => {
    // 两个必填项都被清空时立即提示；填写过程中不报格式错误，留到提交时
    show(profileMissingIdentity(get()) ? MISSING_IDENTITY_TEXT : "");
    onChange?.(get());
  };
  for (const node of [nick, starCode, uid]) node?.addEventListener("input", sync);

  // 「历史填写」行（§6.1-3）：点标签把该身份填入三格，并按手动输入的规则同步行内提示
  const historyBox = root?.querySelector<HTMLElement>("[data-profile-history]") ?? null;
  const refreshHistory = () =>
    renderProfileHistory(historyBox, (saved) => {
      fill(saved);
      sync();
    });
  refreshHistory();

  return {
    get,
    fill,
    /** 在市场分类间同步已保存的身份，保留当前表单中未保存的修改。 */
    refreshSaved() {
      const saved = readProfile();
      if (lastSaved && (!sameProfile(get(), lastSaved) || sameProfile(saved, lastSaved))) return;
      fill(saved);
      lastSaved = saved;
    },
    save(profile: Publisher) {
      writeProfile(profile);
      lastSaved = profile;
    },
    /** 重新读取 localStorage 并渲染「历史填写」行（弹窗每次打开时调用） */
    refreshHistory,
    /** 预检：有错时在行内显示并聚焦到对应输入框 */
    validate(): Publisher | null {
      const profile = get();
      const error = validateProfile(profile);
      if (!error) {
        show("");
        return profile;
      }
      show(error.message, error.field);
      ({ nick, starCode, uid })[error.field]?.focus();
      return null;
    },
    /** 服务端返回 field 时把提示落到对应输入框 */
    showError(message: string, field?: string) {
      const name = field === "nick" || field === "starCode" || field === "uid" ? field : undefined;
      show(message, name);
    },
  };
}

// ---------- 接口封装 ----------
export class ApiError extends Error {
  status: number;
  code: string;
  field?: string;
  constructor(status: number, message: string, code = "", field?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      cache: "no-store",
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, "网络好像开小差了，请稍后再试");
  }
  let body: { error?: { code?: string; message?: string; field?: string } } | null = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.error?.message || "请求没有成功，请稍后再试",
      body?.error?.code ?? "",
      body?.error?.field,
    );
  }
  return body as T;
}

/**
 * 发布（POST）：同一身份已有记录且价格冲突时，服务端返回 409 REPLACE_CONFIRM；
 * 这里用服务端 message 弹确认框，确认后带 confirmReplace: true 重发，取消则返回 undefined（不做任何修改）。
 */
export async function publish<T>(path: string, body: Record<string, unknown>): Promise<T | undefined> {
  let confirmReplace = false;
  for (;;) {
    try {
      return await request<T>(path, {
        method: "POST",
        body: JSON.stringify({ ...body, ...(confirmReplace ? { confirmReplace: true } : {}) }),
      });
    } catch (error) {
      const needConfirm = error instanceof ApiError && error.status === 409 && error.code === "REPLACE_CONFIRM";
      if (!needConfirm) throw error;
      if (!window.confirm(error.message)) return undefined;
      confirmReplace = true;
    }
  }
}

export const fetchCrops = (fresh = false) => request<MarketResponse<CropPost>>(`/api/market/crops${fresh ? "?fresh=1" : ""}`);
export async function fetchShopPage({ page = 1, shelf = "", q = "", seed, fresh = false, signal }: {
  page?: number;
  shelf?: string;
  q?: string;
  seed?: number;
  fresh?: boolean;
  signal?: AbortSignal;
} = {}) {
  const params = new URLSearchParams({ view: "page", page: String(page) });
  if (shelf) params.set("shelf", shelf);
  if (seed !== undefined) params.set("seed", String(seed));
  else if (q) params.set("q", q);
  if (fresh) params.set("fresh", "1");
  const data = await request<unknown>(`/api/market/shop?${params}`, { signal });
  if (!isShopPage(data)) throw new ApiError(502, "商店分页数据格式不符，请刷新页面后再试", "INVALID_SHOP_PAGE");
  return data;
}
export const fetchState = () => request<MarketState>("/api/market/state");

// ---------- 时间格式化 ----------
/** 「剩余X 小时 Y 分后清空」；不足 1 分钟显示「即将清空」，已过点显示「已到清空时间」。 */
export function formatCountdown(remainMs: number) {
  if (remainMs <= 0) return "已到清空时间";
  if (remainMs < 60_000) return "即将清空";
  const minutes = Math.floor(remainMs / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `剩余${hours} 小时 ${rest} 分后清空` : `剩余${rest} 分后清空`;
}

/** 相对时间：「刚刚」「X 分钟前」「X 小时前」「X 天前」。pastMs 为已过去的毫秒数。 */
export function formatRelative(pastMs: number) {
  if (pastMs < 60_000) return "刚刚";
  const minutes = Math.floor(pastMs / 60_000);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

/** 先按上海换期规则显示，收到列表后再校准时钟与下次换期时间。 */
export function createMarketCountdown(element: HTMLElement, kind: "crops" | "shop") {
  const getPeriod = kind === "crops" ? cropPeriod : shopPeriod;
  let offset = 0;
  let resetAt = 0;
  const countdown = {
    onReset: undefined as (() => void) | undefined,
    now: () => Date.now() + offset,
    sync(serverNow: string, serverResetAt: string) {
      const now = Date.parse(serverNow);
      if (Number.isFinite(now)) offset = now - Date.now();
      if (Date.parse(serverResetAt) > Date.now() + offset) setDeadline(serverResetAt);
      tick();
    },
  };
  function setDeadline(iso: string) {
    resetAt = Date.parse(iso);
    if (element.dataset.reset !== iso) element.dataset.reset = iso;
  }
  function tick() {
    const now = Date.now() + offset;
    if (now >= resetAt) {
      setDeadline(getPeriod(now).resetAt);
      countdown.onReset?.();
    }
    const text = formatCountdown(resetAt - now);
    if (element.textContent !== text) element.textContent = text;
  }
  tick();
  window.setInterval(tick, 1000);
  return countdown;
}

// ---------- 首屏快照 ----------
const SNAPSHOT_PREFIX = "pp_wiki_market_snapshot_v1:";
const snapshotKey = (kind: MarketKind) => SNAPSHOT_PREFIX + (kind === "shop" ? "shop-page" : kind);

export function clearShopSnapshot(legacyOnly = false) {
  try {
    localStorage.removeItem(SNAPSHOT_PREFIX + "shop");
    if (!legacyOnly) localStorage.removeItem(snapshotKey("shop"));
  } catch {
    /* 存储不可用时，列表仍可直接刷新 */
  }
}

export type ConsignmentListing = {
  id: string;
  period: string;
  createdAt: number;
  updatedAt: number;
  profile: Publisher;
  entry: ConsignmentInput;
};

export type ConsignmentGroup = {
  itemId: number;
  sizeTag: ConsignmentInput["sizeTag"];
  shiny: boolean;
  count: number;
};

type ConsignmentPeriod = { now: string; period: string; resetAt: string };
type ConsignmentIndex = ConsignmentPeriod & { groups: ConsignmentGroup[]; preview?: ConsignmentQuotePage[] };
export type ConsignmentQuotePage = { key: string; listings: ConsignmentListing[]; nextCursor: string | null };

export const consignmentGroupKey = ({ itemId, sizeTag, shiny }: Omit<ConsignmentGroup, "count">) =>
  `${itemId}:${sizeTag ?? ""}:${shiny ? 1 : 0}`;

export function fetchConsignmentQuotes(period: string, groups: string[], cursor?: string) {
  const query = new URLSearchParams({ view: "quotes", period, groups: groups.join(",") });
  if (cursor) query.set("cursor", cursor);
  return request<ConsignmentPeriod & { groups: ConsignmentQuotePage[] }>(`/api/market/consignments?${query}`);
}

type MarketSnapshotByKind = {
  crops: MarketResponse<CropPost>;
  shop: ShopPage;
  consignments: ConsignmentIndex;
};
type MarketKind = keyof MarketSnapshotByKind;

export function readMarketSnapshot<K extends MarketKind>(kind: K): MarketSnapshotByKind[K] | undefined {
  const now = Date.now();
  const current = kind === "crops" ? cropPeriod(now) : shopPeriod(now);
  const cached = readJson<Partial<MarketSnapshotByKind[MarketKind]> & { groups?: unknown; posts?: unknown }>(snapshotKey(kind), {});
  const key = kind === "consignments" ? "groups" : "posts";
  if (cached?.period === current.period && cached.resetAt === current.resetAt && Array.isArray(cached[key])) {
    if (kind === "shop" && (!isShopPage(cached) || cached.page !== 1)) return;
    return cached as MarketSnapshotByKind[K];
  }
}

const marketRequests = new Map<MarketKind, Promise<MarketSnapshotByKind[MarketKind]>>();
export const fetchConsignments = (preview = false) => request<ConsignmentIndex>(
  `/api/market/consignments?view=index${preview ? "&preview=1" : ""}`,
);
const SNAPSHOT_EVENT = "market-snapshot";

export function writeMarketSnapshot<K extends MarketKind>(kind: K, data: MarketSnapshotByKind[K]) {
  const cached = readMarketSnapshot(kind);
  if (cached && Date.parse(cached.now) >= Date.parse(data.now)) return;
  writeJson(snapshotKey(kind), data);
  window.dispatchEvent(new CustomEvent(SNAPSHOT_EVENT, { detail: { kind, data } }));
}

export function requestMarketSnapshot<K extends MarketKind>(kind: K): Promise<MarketSnapshotByKind[K]> {
  const cached = readMarketSnapshot(kind);
  if (cached && Math.abs(Date.now() - Date.parse(cached.now)) < (kind === "consignments" ? 15_000 : 60_000)) return Promise.resolve(cached);

  const pending = marketRequests.get(kind);
  if (pending) return pending as Promise<MarketSnapshotByKind[K]>;
  const request = { crops: fetchCrops, shop: fetchShopPage, consignments: () => fetchConsignments(true) }[kind]();
  marketRequests.set(kind, request);
  const clear = () => { marketRequests.delete(kind); };
  void request.then(clear, clear);
  return request as Promise<MarketSnapshotByKind[K]>;
}

export function onMarketSnapshot<K extends MarketKind>(kind: K, update: (data: MarketSnapshotByKind[K]) => void) {
  window.addEventListener(SNAPSHOT_EVENT, (event) => {
    const { kind: updatedKind, data } = (event as CustomEvent).detail;
    if (updatedKind === kind) update(data);
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== snapshotKey(kind)) return;
    const data = readMarketSnapshot(kind);
    if (data) update(data);
  });
}

// ---------- 目录 ----------
let catalogPromise: Promise<MarketCatalog> | undefined;

/** 同一构建的词表可直接重用，避免读取本地快照时等待网络。 */
export function loadCatalog(version: string): Promise<MarketCatalog> {
  const key = "pp_wiki_market_catalog";
  const { version: storedVersion, catalog } = readJson<{ version?: string; catalog?: MarketCatalog }>(key, {});
  if (version === storedVersion && catalog?.crops && catalog.shop) return Promise.resolve(catalog);

  catalogPromise ??= fetch(`/data/market/catalog.json?v=${encodeURIComponent(version)}`).then(async (response) => {
    if (!response.ok) throw new Error("词表加载失败");
    const catalog = (await response.json()) as MarketCatalog;
    writeJson(key, { version, catalog });
    return catalog;
  });
  // 失败时不缓存，下次可以重试
  catalogPromise.catch(() => {
    catalogPromise = undefined;
  });
  return catalogPromise;
}

/** 目录里的图标路径（如 assets/standalone/x.png）转成站内 URL。 */
export function iconUrl(icon: string | null | undefined) {
  return icon ? "/assets/" + icon.replace(/^\/?(?:assets\/)?/, "") : undefined;
}

export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

// ---------- 轻提示（复用全站 .toast 节点） ----------
let toastTimer: number | undefined;
export function toast(text: string) {
  const node = document.querySelector<HTMLElement>(".toast");
  if (!node) return;
  // 模态弹窗位于顶层，页面里的提示会被遮罩盖住：打开着弹窗时把提示节点挪进去
  (document.querySelector("dialog[open] .journal-panel") || document.body).append(node);
  node.textContent = text;
  node.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    node.hidden = true;
  }, 2400);
}

// ---------- 小工具 ----------
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function formatPrice(price: number) {
  return price.toLocaleString("zh-CN");
}

// ---------- 公开卡片的排序 ----------
export const PUBLIC_LIST_LIMITS = { crops: 20, shop: 10 } as const;

export async function copyMarketText(text: string, success: string, fallback: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(success);
  } catch {
    window.prompt(fallback, text);
  }
}

type RankedMarketEntry = {
  post: { profile: Publisher; period: string };
  entry?: { price?: number; updatedAt?: number };
};

export const MARKET_MISSING = "暂无";

export function createMarketItemIcon(icon: string | null | undefined, quality?: number | IconTier, className = "") {
  const src = iconUrl(icon);
  if (!src) return;
  const thumb = el("span", `market-quality-icon ${className}`.trim());
  const tier = typeof quality === "number" ? itemQuality(quality)?.tier : quality;
  if (tier) thumb.dataset.iconTier = tier;
  const image = el("img");
  image.src = src;
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  thumb.append(image);
  return thumb;
}

export function createMarketCard(
  template: HTMLTemplateElement,
  item: { name: string; icon: string | null; qualityRank?: number; iconTier?: IconTier },
  ranked: RankedMarketEntry[],
  kind: "crops" | "shop" | "consignments",
  referencePrice?: number | null,
) {
  const card = template.content.querySelector("article")!.cloneNode(true) as HTMLElement;
  const starLength = Math.max(0, ...ranked.map(({ post }) => post.profile.starCode.length));
  const uidLength = Math.max(0, ...ranked.map(({ post }) => post.profile.uid.length));
  // 超过默认列宽时加宽整列，各行仍保持对齐。
  if (starLength > 8) card.style.setProperty("--market-list-star-width", `${starLength * 7 + 14}px`);
  if (uidLength > 9) card.style.setProperty("--market-list-uid-width", `${Math.max(82, uidLength * 7 + 14)}px`);
  const title = card.querySelector<HTMLElement>(".card-title")!;
  title.textContent = item.name;
  title.title = item.name;
  const thumb = createMarketItemIcon(item.icon, item.iconTier ?? item.qualityRank, "thumb-box thumb-md card-tier-orb");
  if (thumb) {
    card.classList.add("card-icon-core");
    card.querySelector(".card-title-row")!.prepend(thumb);
  }
  const price = priceFragment(referencePrice);
  if (price) {
    const reference = el("span", "market-listing-ref");
    reference.title = `参考价 ${price.textContent}`;
    reference.append(price);
    title.after(reference);
  }
  const share = card.querySelector<HTMLButtonElement>(".market-share")!;
  share.setAttribute("aria-label", `分享${item.name}`);
  share.addEventListener("click", () => {
    if (!ranked.length) {
      toast("这张卡片还没有记录，等有谷民分享后再来试试吧");
      return;
    }
    const rows = ranked.slice(0, 3).map(({ post: { profile }, entry }) => ({
      profile: { nick: profile.nick, starCode: profile.starCode }, price: entry?.price,
    }));
    void copyShareText(shareListingText(kind, item.name, rows, ranked[0].post.period, referencePrice), toast);
  });
  return { card, list: card.querySelector("ul")! };
}

function createIdentityCell(label: "星空码" | "UID", value: string, color: "blue" | "gold") {
  if (!value) {
    const placeholder = el("span", "market-list-placeholder", MARKET_MISSING);
    placeholder.setAttribute("aria-label", `${label} 未填写`);
    return placeholder;
  }
  const button = el("button", `tag tag-xs tag-${color} market-copy market-identity`, value);
  button.type = "button";
  const labelText = label === "UID" ? " UID" : label;
  button.title = `复制${labelText} ${value}`;
  button.setAttribute("aria-label", button.title);
  button.addEventListener("click", () => {
    void copyMarketText(value, `已复制${labelText}`, `请手动复制${labelText}`);
  });
  return button;
}

export function createMarketRow(params: {
  post: { profile: Publisher };
  price?: number;
  shopPosition?: "inside" | "outside";
  showMissingNick?: boolean;
  showPublisher?: boolean;
}) {
  const { post, price, shopPosition, showPublisher = true } = params;
  const row = el("li", "market-list-row");
  if (shopPosition) {
    const location = shopPosition === "inside" ? "商店内部" : "商店外部";
    row.dataset.shopPosition = shopPosition;
    row.title = location;
    row.setAttribute("aria-label", `${displayNick(post.profile)} · ${location}`);
  }
  const fragment = priceFragment(price, undefined, false);
  if (fragment) {
    const priceNode = el("span", "market-price");
    priceNode.append(fragment);
    row.append(priceNode);
  }
  if (!showPublisher) return row;
  const { starCode, uid } = post.profile;
  const nick = el("span", "market-nick");
  const name = params.showMissingNick ? post.profile.nick || MARKET_MISSING : displayNick(post.profile);
  nick.title = name;
  nick.append(el("span", "market-nick-text", name));
  row.append(nick, createIdentityCell("星空码", starCode, "blue"), createIdentityCell("UID", uid, "gold"));
  return row;
}

// ---------- 发布弹窗（按钮 + <dialog>） ----------
export interface MarketDialog {
  /** 关闭弹窗：右上角 ✕ 与「发布成功」才调用；没有未保存二次确认（§6.1-2） */
  close(): void;
}

/**
 * 把「打开按钮 + 弹窗」接起来（§6.1-2）：只有右上角 ✕ 会关闭弹窗，遮罩点击与 Esc 都不关。
 * onOpen 在 showModal() 之前调用（用于带入已有内容），onClosed 在弹窗关闭后调用（用于清空编辑器）。
 */
export function initDialog(params: {
  dialog: HTMLDialogElement | null;
  openButton: HTMLButtonElement | null;
  onOpen: () => void;
  onClosed: () => void;
}): MarketDialog {
  const { dialog, openButton, onOpen, onClosed } = params;
  if (!dialog) return { close() {} };
  const closeButton = dialog.querySelector<HTMLButtonElement>("[data-market-close]");

  const close = () => dialog.close();

  // 全站快捷键（Ctrl/Cmd+K 搜索面板）会直接 close() 掉当前打开的弹窗：弹窗开着时在捕获阶段拦下
  document.addEventListener(
    "keydown",
    (event) => {
      if (!dialog.open || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );

  openButton?.addEventListener("click", () => {
    if (dialog.open) return;
    onOpen();
    dialog.showModal();
  });
  closeButton?.addEventListener("click", close);
  // Esc：拦下浏览器默认的关闭，弹窗保持打开（浮层开着时由下拉自己先收起）
  dialog.addEventListener("cancel", (event) => event.preventDefault());
  // 点在弹窗外的遮罩上：不关闭；阻止冒泡，避免全站脚本把弹窗关掉
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    event.stopPropagation();
  });
  // 弹窗关闭（✕ 或发布成功）时，顺手收起还开着的下拉浮层
  dialog.addEventListener("close", () => {
    for (const popover of dialog.querySelectorAll<HTMLElement>("[popover]:popover-open")) popover.hidePopover();
    onClosed();
  });

  return { close };
}

// ---------- 价格展示（§6.4：图标 + n + 碎钱） ----------
/** 价格图标：站内物品 200002「碎钱」的小图（金色的，白昼 / 夜航都清楚） */
export const PRICE_ICON_SRC = "/assets/standalone/58952.png";

/** 价格图标 img：约 14px、垂直居中、不参与无障碍朗读 */
export function priceIcon() {
  const img = el("img", "market-price-icon");
  img.src = PRICE_ICON_SRC;
  img.alt = "";
  return img;
}

/**
 * 价格片段：`图标 n 碎钱`（数字与「碎钱」之间一个空格）。n 为空（null / undefined / 非数字）时返回 null，整段不显示。
 * range 形式（如「6–24 碎钱」）传 text 而不传 n。
 */
export function priceFragment(price: number | null | undefined, text?: string, showUnit = true) {
  const shown = text ?? (typeof price === "number" && Number.isFinite(price) ? formatPrice(price) : "");
  if (!shown) return null;
  const node = el("span", "market-price-frag");
  const amount = el("span", undefined, showUnit ? `${shown} 碎钱` : shown);
  if (!showUnit) amount.append(el("span", "sr-only", " 碎钱"));
  node.append(priceIcon(), amount);
  return node;
}

// ---------- 可搜索下拉 ----------
export interface ComboOption {
  value: number;
  label: string;
  icon?: string | null;
  qualityRank?: number;
  iconTier?: IconTier;
  /** 分组标题（为空或搜索中不显示分组） */
  group?: string;
  /** 额外搜索关键词 */
  keywords?: string;
}

export interface Combobox {
  root: HTMLElement;
  input: HTMLInputElement;
  get(): number | undefined;
  set(value: number | undefined): void;
  setOptions(items: ComboOption[]): void;
  open(): void;
  close(): void;
}

/** 下拉浮层的最大高度（px），超出后在浮层内部滚动 */
const COMBO_MAX_HEIGHT = 240;

/** 单选可搜索下拉：输入框 + 浮层列表（按 group 分组、带图标、支持方向键与回车）。 */
export function createCombobox(params: {
  label: string;
  placeholder: string;
  items: ComboOption[];
  nameOnly?: boolean;
  maxResults?: number;
  /** 开启后 maxResults 为每批数量，触底或方向键越界时继续追加。 */
  loadMore?: boolean;
  minPopupWidth?: number;
  renderOptionDetail?: (item: ComboOption) => HTMLElement | null;
  onSelect?: (value: number | undefined) => void;
}): Combobox {
  const { label, placeholder, maxResults = 60, onSelect } = params;
  let items = params.items;
  let current: number | undefined;
  let visible: ComboOption[] = [];
  let renderedQuery: string | undefined;
  let appendNext: (() => void) | undefined;
  let active = -1;

  const root = el("div", "market-combo");
  const input = el("input", "market-input market-combo-input");
  input.type = "text";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", label);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-autocomplete", "list");
  input.autocomplete = "off";
  const list = el("div", "market-combo-list");
  list.setAttribute("role", "listbox");
  list.setAttribute("popover", "manual");
  list.hidden = true;
  root.append(input, list);

  const labelOf = (value: number) => items.find((item) => item.value === value)?.label ?? "";
  const close = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    document.removeEventListener("pointerdown", closeOnOutsidePress);
    window.removeEventListener("scroll", schedulePlacement, true);
    window.removeEventListener("resize", schedulePlacement);
    window.visualViewport?.removeEventListener("resize", schedulePlacement);
    window.visualViewport?.removeEventListener("scroll", schedulePlacement);
    if (list.matches(":popover-open")) list.hidePopover();
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    list.querySelector(".is-active")?.classList.remove("is-active");
    if (params.loadMore && visible.length > maxResults) {
      renderedQuery = undefined;
      appendNext = undefined;
      list.replaceChildren();
    }
    active = -1;
  };
  const render = () => {
    // 输入框里就是已选项的名字时，展开显示完整列表
    const buildQuery = params.nameOnly ? nameSearchQuery : searchQuery;
    const { text: query, matches } = buildQuery(current !== undefined && input.value === labelOf(current) ? "" : input.value);
    if (query === renderedQuery) return;
    renderedQuery = query;
    visible = [];
    active = -1;
    let cursor = 0;
    let lastGroup: string | undefined;
    const appendBatch = () => {
      const results = document.createDocumentFragment();
      const limit = visible.length + maxResults;
      while (cursor < items.length && visible.length < limit) {
        const item = items[cursor++];
        if (query && !matches(item.label, item.keywords?.toLowerCase(), item.value)) continue;
        visible.push(item);
        if (item.group && !query && item.group !== lastGroup) {
          lastGroup = item.group;
          results.append(el("div", "market-combo-group", item.group));
        }
        const option = el("button", "market-combo-option");
        option.type = "button";
        option.setAttribute("role", "option");
        option.dataset.value = String(item.value);
        const icon = createMarketItemIcon(item.icon, item.iconTier ?? item.qualityRank, "market-icon");
        if (icon) option.append(icon);
        option.append(el("span", undefined, item.label));
        const detail = params.renderOptionDetail?.(item);
        if (detail) option.append(detail);
        results.append(option);
      }
      list.append(results);
      appendNext = params.loadMore && cursor < items.length ? appendBatch : undefined;
    };
    list.replaceChildren();
    appendBatch();
    if (!visible.length) list.append(el("div", "market-combo-empty", "没有匹配的结果"));
    if (params.loadMore) list.scrollTop = 0;
  };
  /**
   * 顶层浮层以文档为绝对定位基准，按输入框位置对齐。
   * 下方不足时可向上展开，手机软键盘弹出后按可视视口重新计算可用高度。
   */
  const place = () => {
    const rect = root.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const gap = 6;
    const below = bottom - rect.bottom - gap - 8;
    const above = rect.top - top - gap - 8;
    const up = below < Math.min(list.scrollHeight, 120) && above > below;
    const room = Math.max(0, Math.min(COMBO_MAX_HEIGHT, up ? above : below));
    list.classList.toggle("is-up", up);
    list.style.maxHeight = `${room}px`;
    let width = rect.width;
    let left = rect.left;
    if (params.minPopupWidth !== undefined) {
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      width = Math.min(Math.max(rect.width, params.minPopupWidth), viewportWidth - 16);
      left = Math.max(viewportLeft + 8, Math.min(rect.left, viewportLeft + viewportWidth - width - 8));
    }
    list.style.width = `${width}px`;
    list.style.left = `${left + window.scrollX}px`;
    list.style.top = `${(up ? rect.top - gap - list.offsetHeight : rect.bottom + gap) + window.scrollY}px`;
  };
  const closeOnOutsidePress = (event: PointerEvent) => {
    if (event.target instanceof Node && !root.contains(event.target)) close();
  };
  let frame = 0;
  const schedulePlacement = (event: Event) => {
    if (event.target === list || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (list.matches(":popover-open")) place();
    });
  };
  const open = () => {
    render();
    // 先按当前宽度定位再进入顶层，避免旧的桌面位置在手机视口里暂时撑宽页面。
    const opening = !list.matches(":popover-open");
    if (opening) place();
    list.hidden = false;
    if (opening) {
      list.showPopover?.();
      input.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", closeOnOutsidePress);
      window.addEventListener("scroll", schedulePlacement, { capture: true, passive: true });
      window.addEventListener("resize", schedulePlacement);
      window.visualViewport?.addEventListener("resize", schedulePlacement);
      window.visualViewport?.addEventListener("scroll", schedulePlacement);
    }
    place();
  };
  const choose = (value: number | undefined) => {
    current = value;
    input.value = value === undefined ? "" : labelOf(value);
    close();
    onSelect?.(value);
  };
  const clear = () => {
    current = undefined;
    input.value = "";
  };

  input.addEventListener("focus", open);
  // 输入框已有焦点时（比如刚选完一项）再点一下，也要能重新展开
  input.addEventListener("click", () => {
    if (list.hidden) open();
  });
  input.addEventListener("input", () => {
    current = undefined;
    open();
    onSelect?.(undefined);
  });
  input.addEventListener("blur", () => {
    // 没选中就点走了：清掉残留的搜索词
    if (current === undefined && input.value) clear();
    close();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      // 浮层开着时，Esc 只收起浮层，不关掉整个发布弹窗
      if (list.hidden) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "Enter") {
      // 回车只用于选中，不触发外层提交
      event.preventDefault();
      if (list.hidden) open();
      else if (visible[active]) choose(visible[active].value);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (list.hidden) open();
    if (event.key === "ArrowDown" && active === visible.length - 1) appendNext?.();
    const nodes = [...list.querySelectorAll<HTMLElement>(".market-combo-option")];
    if (!nodes.length) return;
    active = (active + (event.key === "ArrowDown" ? 1 : -1) + nodes.length) % nodes.length;
    nodes.forEach((node, index) => node.classList.toggle("is-active", index === active));
    // 方向键只滚动列表，避免浏览器把顶层浮层和弹窗外的页面一起滚动。
    const option = nodes[active];
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  });
  if (params.loadMore) list.addEventListener("scroll", () => {
    if (!list.hidden && list.scrollTop + list.clientHeight >= list.scrollHeight - 1) appendNext?.();
  }, { passive: true });
  // 按在浮层的空白或滚动条上时别让输入框失焦（失焦会收起浮层）
  list.addEventListener("mousedown", (event) => event.preventDefault());
  list.addEventListener("click", ({ target }) => {
    const option = target instanceof Element ? target.closest<HTMLButtonElement>("[data-value]") : null;
    if (option) choose(Number(option.dataset.value));
  });
  list.addEventListener("toggle", () => {
    if (!list.matches(":popover-open") && !list.hidden) close();
  });

  return {
    root,
    input,
    open,
    close,
    get: () => current,
    set(value) {
      if (value === undefined || labelOf(value) === "") clear();
      else {
        current = value;
        input.value = labelOf(value);
      }
    },
    setOptions(next) {
      items = next;
      appendNext = undefined;
      renderedQuery = undefined;
      if (current !== undefined && labelOf(current) === "") clear();
    },
  };
}
