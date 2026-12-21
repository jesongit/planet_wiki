import type { D1Database } from "@cloudflare/workers-types";
import type { MarketContext } from "./types.ts";
import {
  BackupError, MAX_DIRECT_LINK, MAX_TOKEN_LENGTH, REF_PATTERN, SHORT_GROUP, SHORT_ORIGIN,
  CODE_PATTERN, TOKEN_PATTERN, applyJournalBackup, decodeBackup, encodeBackup, importLink, importValue,
  readBackupBytes, shortLink, type JournalBackup,
} from "../../src/lib/journal-backup.ts";
import { HttpError, assertRateLimit, assertSameOrigin, clientIp, handle, isMarketDev, json, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS } from "./http.ts";
import { sha256Hex } from "./crypto.ts";
import { verifyMpSession, type MpSessionEnv } from "./mp-session.ts";

interface Env extends MpSessionEnv {
  DB?: D1Database;
  SLINK_ADMIN_TOKEN?: string;
  SLINK?: { fetch(url: string, options: RequestInit): Promise<Response> };
}

function fetchShortLink(env: Env, path: string, options: RequestInit) {
  const url = SHORT_ORIGIN + path;
  return env.SLINK ? env.SLINK.fetch(url, options) : fetch(url, options);
}

const JOURNAL_TABLE = "journal_share_v1";
const RATE_TABLE = "journal_rate_limit_v1";

type ShareContext = Pick<MarketContext, "request" | "waitUntil"> & { env: Env };

function requireDb(env: Env) {
  if (!env.DB) throw new HttpError(503, "NOT_CONFIGURED", "分享码服务尚未配置 D1 存储");
  return env.DB;
}

async function limitD1(db: D1Database, identity: string) {
  const now = Date.now();
  const bucket = Math.floor(now / RATE_LIMIT_WINDOW_MS);
  const expires = (bucket + 1) * RATE_LIMIT_WINDOW_MS;
  const actor = `journal-share:${bucket}:${await sha256Hex(identity)}`;
  const row = await db.prepare(`INSERT INTO ${RATE_TABLE}(actor,hits,expires) VALUES(?,1,?)
    ON CONFLICT(actor) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits`)
    .bind(actor, expires, RATE_LIMIT_MAX).first<{ hits: number }>();
  await db.prepare(`DELETE FROM ${RATE_TABLE} WHERE expires<=?`).bind(now).run();
  const count = row?.hits ?? RATE_LIMIT_MAX + 1;
  assertRateLimit({ allowed: count <= RATE_LIMIT_MAX, count, retryAfterSec: Math.ceil((expires - now) / 1000) });
}

const retention = 30 * 24 * 60 * 60 * 1000;

// 短链只指向固定引用。更换备份时无需改跳转目标，旧地区缓存仍能读到 D1 最新内容。
// 旧引用来自 UUID v4。固定第 13 位为 8，避免与旧随机引用共用键空间。
async function uidRef(uid: string) {
  const digest = await sha256Hex(`xbgd:journal:uid:${uid}`);
  return `@${digest.slice(0, 12)}8${digest.slice(13, 32)}`;
}

async function readToken(db: D1Database, ref: string) {
  const row = await db.prepare(`SELECT token FROM ${JOURNAL_TABLE} WHERE ref=? AND expires>?`)
    .bind(ref, Date.now()).first<{ token: string }>();
  return row?.token ?? null;
}

async function checkedBackup(token: string, uid: string) {
  const backup = await decodeBackup(token).catch(() => null);
  if (backup?.profile?.uid !== uid) throw new HttpError(409, 'UID_MISMATCH', '已有备份无法核对 UID，未覆盖');
  return backup;
}

// 工具箱只管理部分分组。整份覆盖会丢掉网站独有的分组，纯名片也不应清除进度。
async function combine(previous: string, incoming: JournalBackup, uid: string) {
  const current = await checkedBackup(previous, uid);
  const scope = [...new Set([...(current.scope ?? []), ...(incoming.scope ?? [])])];
  const merged = applyJournalBackup(current, incoming, 'replace');
  const mergeOnly = scope.filter(kind => incoming.scope?.includes(kind)
    ? incoming.mergeOnly?.includes(kind) : current.mergeOnly?.includes(kind));
  return encodeBackup({ ...merged, scope, dataVersion: incoming.dataVersion ?? current.dataVersion,
    profile: incoming.profile, craftBag: incoming.craftBag ?? current.craftBag,
    ...(mergeOnly.length ? { mergeOnly } : {}) });
}

export const postJournal = (mode: 'uid' | 'legacy') => ({ request, env }: ShareContext): Promise<Response> => handle(async () => {
  const session = await verifyMpSession(request, env);
  if (!session) assertSameOrigin(request);
  const secret = env.SLINK_ADMIN_TOKEN;
  if (!secret) throw new HttpError(503, "SHORT_CONFIG", "备份短链服务尚未配置");
  if (!request.body || Number(request.headers.get("content-length")) > MAX_TOKEN_LENGTH) {
    throw new HttpError(400, "INVALID_BACKUP", "压缩备份为空或超出容量");
  }
  if (session || !isMarketDev(env)) {
    await limitD1(requireDb(env), session?.subject ?? `ip:${clientIp(request)}`);
  }

  let token: string;
  let backup: JournalBackup;
  try {
    token = new TextDecoder("utf-8", { fatal: true }).decode(await readBackupBytes(request.body, MAX_TOKEN_LENGTH));
    backup = await decodeBackup(token);
    if (mode === 'uid' && !backup.profile?.uid) throw new BackupError("备份必须包含 UID");
  } catch (error) {
    throw new HttpError(400, "INVALID_BACKUP", error instanceof BackupError ? error.message : "压缩备份无效");
  }

  const uid = mode === 'uid' ? backup.profile!.uid : undefined;
  const ref = uid ? await uidRef(uid) : null;
  const db = ref ? requireDb(env) : null;
  const previous = db && ref ? await readToken(db, ref) : null;
  if (uid && previous && previous !== token) token = await combine(previous, backup, uid);
  // D1 单行上限约 2 MB，token 是 ASCII。超限时保留原备份，不先修改短链。
  if (token.length > 1_990_000) throw new HttpError(413, 'BACKUP_TOO_LARGE', '超出云端备份容量，请使用本地文件');
  let link = importLink(ref ?? token);
  if (!uid && link.length > MAX_DIRECT_LINK) {
    const db = requireDb(env);
    const ref = "@" + crypto.randomUUID().replaceAll("-", "");
    await db.prepare(`INSERT INTO ${JOURNAL_TABLE}(ref,token,expires) VALUES(?,?,?)`)
      .bind(ref, token, Date.now() + retention).run();
    link = importLink(ref);
  }
  const upstream = await fetchShortLink(env, "/api/links", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify(uid ? { url: link, group: SHORT_GROUP, code: uid } : { url: link, length: 6 }),
    // 创建成功的响应也带有 Location，保留原响应以读取分享码。
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (upstream?.status === 401 || upstream?.status === 403) {
    throw new HttpError(502, "SHORT_AUTH", "短链服务拒绝了当前配置的令牌，可以使用导入链接");
  }
  if (upstream?.status === 409) {
    throw new HttpError(409, "SHORT_CAPACITY", uid ? "该 UID 的短链已被占用，未覆盖原备份" : "六位分享码已用完");
  }
  const result = upstream?.ok ? await upstream.json().catch(() => null) as { code?: string; group?: string; url?: string } | null : null;
  if (typeof result?.code !== 'string' || !CODE_PATTERN.test(result.code) ||
      (uid && (result.code !== uid || result.group !== SHORT_GROUP || result.url !== new URL(link).href))) {
    throw new HttpError(502, "SHORT_UNAVAILABLE", "无法核对短链服务响应，请稍后重试");
  }
  if (!uid || !db || !ref) return json({ code: result.code });
  // 比较读取时的值，避免两个客户端同时上传时把另一端刚写入的分组静默覆盖。
  const now = Date.now();
  const saved = await db.prepare(`INSERT INTO ${JOURNAL_TABLE}(ref,token,expires) VALUES(?,?,?)
    ON CONFLICT(ref) DO UPDATE SET token=excluded.token, expires=excluded.expires
    WHERE token=? OR expires<=? OR token=excluded.token RETURNING ref`)
    .bind(ref, token, now + retention, previous, now).first();
  if (!saved) throw new HttpError(409, 'BACKUP_CHANGED', '备份已被其他设备更新，请先同步后重试');
  return json({ code: uid, link: shortLink(uid) });
});

export const getJournal = (mode: 'uid' | 'legacy') => ({ request, env }: ShareContext): Promise<Response> => handle(async () => {
  const params = new URL(request.url).searchParams;
  const ref = params.get("ref");
  const uid = params.get('uid');
  if (ref !== null || mode === 'uid') {
    if (ref !== null && (!REF_PATTERN.test(ref) || uid !== null || params.has('code'))) throw new HttpError(400, "INVALID_REF", "导入链接无效");
    if (ref === null && (!uid || !/^\d{1,20}$/.test(uid) || params.has('code') || params.getAll('uid').length !== 1)) {
      throw new HttpError(400, 'INVALID_UID', 'UID 格式有误');
    }
    const token = await readToken(requireDb(env), ref ?? await uidRef(uid!));
    if (!token) throw new HttpError(404, "BACKUP_NOT_FOUND", "暂未找到备份，刚生成的链接请稍后重试");
    if (uid) await checkedBackup(token, uid);
    return json({ token });
  }

  const code = params.get("code");
  if (!code || !CODE_PATTERN.test(code) || uid !== null) throw new HttpError(400, "INVALID_CODE", "分享码格式有误");
  const path = `/${encodeURIComponent(code)}`;
  const upstream = await fetchShortLink(env, path, {
    method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!upstream || upstream.status >= 500) {
    throw new HttpError(502, "SHORT_UNAVAILABLE", "暂时无法读取分享码，请稍后重试");
  }
  const location = upstream.status === 302 ? upstream.headers.get("Location") : null;
  const target = location ? URL.parse(location) : null;
  const value = target && importValue(target);
  if (!value || (!REF_PATTERN.test(value) && !TOKEN_PATTERN.test(value))) {
    throw new HttpError(404, "CODE_NOT_FOUND", "找不到这个分享码对应的手账备份");
  }
  return json({ token: value });
});
