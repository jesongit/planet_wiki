import type { ConsignmentInput, ConsignmentSizeTag } from "../../../../src/lib/consignment.ts";
import type { CropConflict } from "../../../../functions/_lib/merge.ts";
import type { CropPost, CropPriceEntry, MarketChannel, MarketState, PeriodInfo, Publisher, ShopItem, ShopPost } from "../../../../functions/_lib/types.ts";
import { BACKUP_ENDPOINT, SHARE_ENDPOINT } from "../../../../src/lib/journal-backup.ts";
import { isShopPage } from "../../../../src/lib/shop-page-shape.ts";
import { marketRead, snapshot, invalidateMarkets } from './market-cache.ts';
import { holdUpdates } from "./updates.ts";
import { API_BASE } from "../config/env.ts";

type Method = "GET" | "POST" | "PATCH" | "DELETE";
type ApiFailure = { error?: { code: string; message: string; field?: string; conflicts?: CropConflict[] } };
type Session = { token: string; expiresAt: number };
export type MarketList<T> = PeriodInfo & { now: string; posts: T[]; totals: { posts: number; items: number } };

export class MarketApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string,
    readonly field?: string, readonly conflicts?: CropConflict[]) {
    super(message);
  }
}

function send<T>(path: string, method: Method, body?: unknown, token?: string) {
  if (method === "GET") return request<T>(path, method, body, token);
  const release = holdUpdates();
  return request<T>(path, method, body, token).finally(release);
}

async function request<T>(path: string, method: Method, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = typeof body === "string" ? "text/plain" : "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  let status: number;
  let result: unknown;
  // #ifdef H5
  const response = await fetch(API_BASE + path, { method, headers, body: payload }).catch(() => {
    throw new Error("无法连接服务，请检查网络后重试");
  });
  status = response.status;
  result = await response.json().catch(() => null);
  // #endif
  // #ifndef H5
  // The PATCH editor is H5-only. WeChat does not include PATCH in uni.request.
  const reply = await uni.request({ url: API_BASE + path, method: method as Exclude<Method, "PATCH">, header: headers, data: payload, timeout: 30_000 }).catch(() => {
    throw new Error("无法连接服务，请检查网络后重试");
  });
  status = reply.statusCode;
  result = reply.data;
  // #endif
  if (method !== 'GET' && status >= 200 && status < 300 && path.startsWith('/api/market/')) invalidateMarkets();
  if (status === 204) return undefined as T;
  if (status < 200 || status >= 300 || !result) {
    const error = (result as ApiFailure | null)?.error;
    throw new MarketApiError(status, error?.code ?? "REQUEST_FAILED", error?.message ?? `服务请求失败（HTTP ${status}）`, error?.field, error?.conflicts);
  }
  return result as T;
}

// #ifndef H5
let session: Session | undefined;
let pending: Promise<Session> | undefined;

function getSession() {
  if (session && session.expiresAt > Date.now()) return Promise.resolve(session);
  pending ??= uni.login({ provider: "weixin" })
    .catch(() => { throw new Error("微信登录失败，请重试"); })
    .then(({ code }) => send<Session>("/api/mp/session", "POST", { code }))
    .then(result => { session = result; return result; })
    .finally(() => { pending = undefined; });
  return pending;
}
// #endif

async function write<T>(path: string, body: unknown) {
  // #ifdef H5
  return send<T>(path, "POST", body);
  // #endif
  // #ifndef H5
  const current = await getSession();
  try {
    return await send<T>(path, "POST", body, current.token);
  } catch (error) {
    if (!invalidSession(error)) throw error;
    if (session === current) session = undefined;
    const refreshed = await getSession();
    return send<T>(path, "POST", body, refreshed.token).catch(error => {
      if (invalidSession(error) && session === refreshed) {
        session = undefined;
      }
      throw error;
    });
  }
  // #endif
}

function invalidSession(error: unknown) {
  return error instanceof MarketApiError && error.status === 401 && error.code === "INVALID_SESSION";
}

export function marketState() {
  return send<MarketState>("/api/market/state", "GET");
}

function readBoard<T>(key: string, load: () => Promise<T>, fresh = false, reuse = false, validate?: (value: unknown) => value is T) {
  // #ifdef H5
  // 页面首屏可重用快照。独立 API 调用、后续分页等仍直接读取服务端。
  if (!reuse && !fresh) return load();
  // #endif
  return marketRead(key, load, fresh, undefined, validate);
}

export function marketList<T extends MarketChannel>(channel: T, fresh = false, reuse = false) {
  const path = `/api/market/${channel}`;
  return readBoard(path, () => send<MarketList<T extends "crops" ? CropPost : ShopPost>>(path + (fresh ? '?fresh=1' : ''), 'GET'), fresh, reuse);
}

export interface ShopFilters {
  shelf?: string;
  q?: string;
  seed?: number;
}

export function shopFiltersFromOptions({ q, shelf, seed }: Record<string, string | undefined>): ShopFilters {
  return { q, shelf, seed: seed && /^\d+$/.test(seed) ? Number(seed) : undefined };
}

export const peekCrops = () => snapshot<MarketList<CropPost>>('/api/market/crops');

function shopPath({ page = 1, shelf, q, seed }: ShopFilters & { page?: number }) {
  let query = `?view=page&page=${page}`;
  if (shelf) query += "&shelf=" + encodeURIComponent(shelf);
  if (seed !== undefined) query += "&seed=" + seed;
  else if (q) query += "&q=" + encodeURIComponent(q);
  return '/api/market/shop' + query;
}

export const peekShopPage = (filters: ShopFilters = {}) => snapshot(shopPath(filters), undefined, isShopPage);
export async function fetchShopPage(filters: ShopFilters & { page?: number; fresh?: boolean; reuse?: boolean } = {}) {
  const path = shopPath(filters);
  return readBoard(path, async () => {
    const data = await send<unknown>(path + (filters.fresh ? '&fresh=1' : ''), 'GET');
    if (!isShopPage(data)) throw new MarketApiError(502, 'INVALID_SHOP_PAGE', '商店分页数据格式不符，请刷新页面后再试');
    return data;
  }, filters.fresh, filters.reuse, isShopPage);
}

export function publishCrops(body: { profile: Publisher; period?: string; entries: CropPriceEntry[]; confirmReplace?: true }) {
  return write<{ post: CropPost }>("/api/market/crops", body);
}

export async function publishShop(body: { profile: Publisher; items: ShopItem[] }) {
  // 服务端返回整张货架，个人记录只合并这次实际提交的商品。
  const submitted = new Set(body.items.map(item => item.itemId));
  const { post } = await write<{ post: ShopPost }>("/api/market/shop", body);
  return { post: { ...post, items: post.items.filter(item => submitted.has(item.itemId)) } };
}

export function journalShareValue(query: { code: string } | { ref: string }) {
  const [key, value] = Object.entries(query)[0];
  return send<{ token: string }>(`${SHARE_ENDPOINT}?${key}=${encodeURIComponent(value)}`, "GET");
}

export function journalBackupValue(query: { uid: string } | { ref: string }) {
  const [key, value] = Object.entries(query)[0];
  return send<{ token: string }>(`${BACKUP_ENDPOINT}?${key}=${encodeURIComponent(value)}`, "GET");
}

export function postJournalBackup(token: string) {
  return write<{ code: string; link: string }>(BACKUP_ENDPOINT, token);
}

const consignmentsPath = "/api/market/consignments";
export interface ConsignmentGroup {
  itemId: number;
  sizeTag: ConsignmentSizeTag | null;
  shiny: boolean;
  count: number;
}
export interface ConsignmentListing {
  id: string;
  period: string;
  profile: Publisher;
  entry: ConsignmentInput;
  createdAt: number;
  updatedAt: number;
}
export type OwnedConsignment = ConsignmentListing & { editToken: string };
interface ConsignmentQuotePage {
  key: string;
  listings: ConsignmentListing[];
  nextCursor: string | null;
}

export const consignmentGroupKey = ({ itemId, sizeTag, shiny }: ConsignmentGroup) =>
  itemId + ":" + (sizeTag ?? "") + ":" + Number(shiny);

type Directory = PeriodInfo & { now: string; groups: ConsignmentGroup[]; preview?: ConsignmentQuotePage[] };
type Quotes = { groups: ConsignmentQuotePage[] };
const directoryPath = consignmentsPath + '?view=index&preview=1';
export const peekConsignments = () => snapshot<Directory>(directoryPath);
export function consignmentIndex(fresh = false) {
  return marketRead(directoryPath, () => send<Directory>(directoryPath, 'GET'), fresh);
}

const quoteQuery = (groups: string[], period: string) => '?view=quotes&groups=' + encodeURIComponent(groups.join(',')) + '&period=' + encodeURIComponent(period);
export const peekQuotes = (groups: string[], period: string) => peekConsignments()?.period === period
  ? snapshot<Quotes>(directoryPath + '#' + quoteQuery(groups, period)) : undefined;
export function consignmentQuotes(groups: string[], period: string, cursor?: string | null, fresh = false) {
  const query = quoteQuery(groups, period);
  if (cursor) return send<Quotes>(consignmentsPath + query + '&cursor=' + encodeURIComponent(cursor), 'GET');
  return marketRead(directoryPath + '#' + query, () => send<Quotes>(consignmentsPath + query, 'GET'), fresh, directoryPath);
}

type ConsignmentPublishEntry = Omit<ConsignmentInput, "xianyuPrice" | "xianyuUrl" | "sizeTag">;

export function publishConsignments(body: { period: string; profile: Publisher; entries: ConsignmentPublishEntry[] }) {
  return write<{ listings: OwnedConsignment[] }>(consignmentsPath, body);
}

// #ifdef H5
export function updateConsignment({ id, period, profile, editToken }: OwnedConsignment, entry: ConsignmentPublishEntry) {
  return send<{ listing: ConsignmentListing }>(`${consignmentsPath}/${encodeURIComponent(id)}`, "PATCH", { period, profile, editToken, entry });
}

export function removeConsignment({ id, period, profile, editToken }: OwnedConsignment) {
  return send<void>(`${consignmentsPath}/${encodeURIComponent(id)}`, "DELETE", { period, profile, editToken });
}
// #endif

export function markConsignmentSoldOut(id: string, period: string) {
  return write<void>(consignmentsPath + "/" + encodeURIComponent(id) + "/sold-out", { period });
}
