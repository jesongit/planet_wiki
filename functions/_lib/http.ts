/**
 * HTTP 公共逻辑：JSON 响应、统一错误、同源 Origin 校验、IP 限流。
 *
 * 错误统一返回 `{ error: { code, message, field? } }`，message 为可直接展示给玩家的简体中文。
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { MarketEnv, ValidationError } from "./types.ts";
import { sha256Hex } from "./crypto.ts";

/** 带状态码的业务错误；在处理函数里 throw，由 handle() 统一转成响应 */
export class HttpError extends Error {
  status: number;
  code: string;
  field?: string;
  /** 额外数据（如 409 REPLACE_CONFIRM 的 conflicts） */
  extra?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, field?: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.field = field;
    this.extra = extra;
  }

  toBody(): { error: ValidationError & Record<string, unknown> } {
    const base = this.field === undefined ? { code: this.code, message: this.message } : { code: this.code, message: this.message, field: this.field };
    return { error: this.extra ? { ...base, ...this.extra } : base };
  }
}

export const badRequest = (e: ValidationError): HttpError => new HttpError(400, e.code, e.message, e.field);
export const notFound = (message = "没有找到这条信息"): HttpError => new HttpError(404, "NOT_FOUND", message);

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

/** JSON 响应（一律 no-store，数据是实时的） */
export function json<T>(data: T, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

/** 空响应（204） */
export function noContent(): Response {
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}

/** 空体 404 JSON（给未匹配到的 /api/market/* 子路径用） */
export function notFoundResponse(): Response {
  return json({ error: { code: "NOT_FOUND", message: "接口不存在" } }, 404);
}

/** 请求体上限（字节），正常提交远小于此 */
const MAX_BODY_BYTES = 256 * 1024;

/** 读取并解析 JSON 请求体；空体 / 非法 JSON / 过大 都返回 400 */
export async function readJsonBody(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "提交的内容太大了");
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new HttpError(400, "INVALID_BODY", "读取提交内容失败，请重试");
  }
  if (!text.trim()) throw new HttpError(400, "INVALID_BODY", "提交内容为空");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "INVALID_JSON", "提交的数据格式有误，请刷新页面后重试");
  }
}

// 仅输出固定分类。错误原文、堆栈、URL 参数可能含 SQL、搜索词或访问凭证。
export function failureKind(error: unknown) {
  if (!(error instanceof Error)) return "unknown";
  const text = error.message + (error.cause instanceof Error ? ` ${error.cause.message}` : "");
  if (/different request|another request|I\/O on behalf/i.test(text)) return "request_context";
  if (/D1_|SQLITE_|database/i.test(text)) {
    if (/overload|SQLITE_BUSY|database is locked/i.test(text)) return "d1_overloaded";
    if (/timeout|timed out/i.test(text)) return "d1_timeout";
    if (/no such (column|table)/i.test(text)) return "d1_schema";
    if (/quota|limit exceeded/i.test(text)) return "d1_limit";
    return "d1_other";
  }
  if (/^KV /i.test(text)) return "kv";
  if (error instanceof TypeError) return "type";
  if (error instanceof SyntaxError) return "syntax";
  return "other";
}

/**
 * 统一错误出口：
 * - HttpError → 对应状态码
 * - 其他未捕获异常 → 500，响应里不带任何内部信息，仅在服务端日志里记录
 */
export async function handle(fn: () => Promise<Response>, operation: "crops.read" | "shop.read" | "other" = "other"): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpError) return json(err.toBody(), err.status);
    console.error("[market] unexpected error", { operation, kind: failureKind(err) });
    return json({ error: { code: "INTERNAL", message: "服务暂时出了点问题，请稍后再试" } }, 500);
  }
}

/** 取请求自身的 origin（Pages 里 request.url 已是用户访问的地址） */
export function requestOrigin(request: Request): string {
  return new URL(request.url).origin;
}

/**
 * 变更接口的同源校验：`Origin` 必须存在且与请求同源，否则 403。
 * 浏览器对 POST/PUT/DELETE 的 fetch 一定会带 Origin；缺失的一律视为非浏览器请求拒绝。
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== requestOrigin(request)) {
    throw new HttpError(403, "FORBIDDEN_ORIGIN", "请求来源不可信，请从本站页面操作");
  }
}

/** 客户端 IP：Cloudflare 边缘一定会带 CF-Connecting-IP；本地开发回退到 x-forwarded-for */
export function clientIp(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return "unknown";
}

/** 限流：每个 IP 每 10 分钟桶最多 20 次写 */
export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const RATE_LIMIT_MAX = 20;

type RateLimitEnv = Pick<MarketEnv, "MARKET_DEV">;

export function isMarketDev(env: RateLimitEnv): boolean {
  // Pages 构建变量不保证存在于 Functions 运行时，只有显式本地开关才豁免。
  return env.MARKET_DEV === "1";
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterSec: number;
}

/**
 * 基于 `rate_limits` 表的固定窗口计数。
 * key = `${sha256(ip)}:${bucket}`，不落明文 IP；行在桶过期后由 cleanup 顺带删除。
 */
export async function checkRateLimit(db: D1Database, ip: string, now = Date.now(), env?: RateLimitEnv): Promise<RateLimitResult> {
  if (env && isMarketDev(env)) return { allowed: true, count: 0, retryAfterSec: 0 };
  const bucket = Math.floor(now / RATE_LIMIT_WINDOW_MS);
  const expiresAt = (bucket + 1) * RATE_LIMIT_WINDOW_MS;
  const key = `${await sha256Hex(`ip:${ip}`)}:${bucket}`;
  await db
    .prepare(
      `INSERT INTO rate_limits(key, count, expires_at) VALUES(?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET count = count + 1`,
    )
    .bind(key, expiresAt)
    .run();
  const res = await db.prepare(`SELECT count FROM rate_limits WHERE key = ?`).bind(key).first<{ count: number }>();
  const count = res?.count ?? 0;
  return { allowed: count <= RATE_LIMIT_MAX, count, retryAfterSec: Math.max(1, Math.ceil((expiresAt - now) / 1000)) };
}

/** 限流不通过时抛 429 */
export function assertRateLimit(r: RateLimitResult): void {
  if (!r.allowed) {
    throw new HttpError(429, "RATE_LIMITED", `操作太频繁了，请 ${Math.ceil(r.retryAfterSec / 60)} 分钟后再试`);
  }
}

/** 删除已过期的限流行（写接口成功后顺手调用，失败不影响响应） */
export async function cleanupRateLimits(db: D1Database, now: number = Date.now()): Promise<void> {
  await db.prepare(`DELETE FROM rate_limits WHERE expires_at < ?`).bind(now).run();
}
