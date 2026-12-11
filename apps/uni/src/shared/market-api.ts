import type { ConsignmentInput, ConsignmentSizeTag } from "../../../../src/lib/consignment.ts";
import type { CropPost, CropPriceEntry, MarketChannel, MarketState, PeriodInfo, Publisher, ShopItem, ShopPage, ShopPost } from "../../../../functions/_lib/types.ts";
import { SHARE_ENDPOINT } from "../../../../src/lib/journal-backup.ts";
import { API_BASE } from "../config/env.ts";

type Method = "GET" | "POST";
type ApiFailure = { error?: { code: string; message: string } };
type Session = { token: string; expiresAt: number };
export type MarketList<T> = PeriodInfo & { now: string; posts: T[]; totals: { posts: number; items: number } };

export class MarketApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

async function send<T>(path: string, method: Method, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = typeof body === "string" ? "text/plain" : "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  let status: number;
  let result: unknown;
  // #ifdef H5
  const response = await fetch(path, { method, headers, body: payload }).catch(() => {
    throw new Error("无法连接服务，请检查网络后重试");
  });
  status = response.status;
  result = await response.json().catch(() => null);
  // #endif
  // #ifndef H5
  const reply = await uni.request({ url: API_BASE + path, method, header: headers, data: payload, timeout: 30_000 }).catch(() => {
    throw new Error("无法连接服务，请检查网络后重试");
  });
  status = reply.statusCode;
  result = reply.data;
  // #endif
  if (status === 204) return undefined as T;
  if (status < 200 || status >= 300 || !result) {
    const error = (result as ApiFailure | null)?.error;
    throw new MarketApiError(status, error?.code ?? "REQUEST_FAILED", error?.message ?? `服务请求失败（HTTP ${status}）`);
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

export function marketList<T extends MarketChannel>(channel: T, fresh = false) {
  return send<MarketList<T extends "crops" ? CropPost : ShopPost>>(`/api/market/${channel}${fresh ? "?fresh=1" : ""}`, "GET");
}

export interface ShopFilters {
  shelf?: string;
  q?: string;
  seed?: number;
}

export function shopFiltersFromOptions({ q, shelf, seed }: Record<string, string | undefined>): ShopFilters {
  return { q, shelf, seed: seed && /^\d+$/.test(seed) ? Number(seed) : undefined };
}

export function fetchShopPage({ page = 1, shelf, q, seed, fresh = false }: ShopFilters & { page?: number; fresh?: boolean } = {}) {
  let query = `?view=page&page=${page}`;
  if (shelf) query += "&shelf=" + encodeURIComponent(shelf);
  if (seed !== undefined) query += "&seed=" + seed;
  else if (q) query += "&q=" + encodeURIComponent(q);
  if (fresh) query += "&fresh=1";
  return send<ShopPage>("/api/market/shop" + query, "GET");
}

export function publishCrops(body: { profile: Publisher; entries: CropPriceEntry[]; confirmReplace?: true }) {
  return write<{ post: CropPost }>("/api/market/crops", body);
}

export function publishShop(body: { profile: Publisher; items: ShopItem[] }) {
  return write<{ post: ShopPost }>("/api/market/shop", body);
}

export function reactToMarket(kind: "like" | "report", postId: string, catalogId: number, active: boolean) {
  return write<{ active: boolean; count: number }>(`/api/market/${kind}`, { postId, catalogId, active });
}

export function journalShareValue(query: { code: string } | { ref: string }) {
  const [key, value] = Object.entries(query)[0];
  return send<{ token: string }>(`${SHARE_ENDPOINT}?${key}=${encodeURIComponent(value)}`, "GET");
}

export function postJournalShare(token: string) {
  return write<{ code: string }>(SHARE_ENDPOINT, token);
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
interface ConsignmentQuotePage {
  key: string;
  listings: ConsignmentListing[];
  nextCursor: string | null;
}

export const consignmentGroupKey = ({ itemId, sizeTag, shiny }: ConsignmentGroup) =>
  itemId + ":" + (sizeTag ?? "") + ":" + Number(shiny);

export function consignmentIndex() {
  return send<PeriodInfo & { now: string; groups: ConsignmentGroup[] }>(consignmentsPath + "?view=index", "GET");
}

export function consignmentQuotes(groups: string[], period: string, cursor?: string | null) {
  const query = "?view=quotes&groups=" + encodeURIComponent(groups.join(",")) + "&period=" + encodeURIComponent(period);
  return send<{ groups: ConsignmentQuotePage[] }>(consignmentsPath + query
    + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""), "GET");
}

export function publishConsignments(body: { period: string; profile: Publisher; entries: ConsignmentInput[] }) {
  return write<{ listings: (ConsignmentListing & { editToken: string })[] }>(consignmentsPath, body);
}

export function markConsignmentSoldOut(id: string, period: string) {
  return write<void>(consignmentsPath + "/" + encodeURIComponent(id) + "/sold-out", { period });
}
