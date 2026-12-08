import type { D1Database } from "@cloudflare/workers-types";
import type { ConsignmentInput } from "../../src/lib/consignment.ts";
import { ensureConsignmentSchema } from "./consignment-schema.ts";
import { randomId, sha256Hex } from "./crypto.ts";
import { HttpError, notFound } from "./http.ts";
import { identityKey } from "./merge.ts";
import type { PeriodInfo, Publisher } from "./types.ts";

const PUBLIC_LIMIT = 200;
const PUBLIC_COLUMNS = "id, period, nick, star_code, uid, entry, created_at, updated_at";
const CURRENT_PERIOD = "unixepoch() * 1000 < ?";
const OWNED_LISTING = `id = ? AND period = ? AND identity = ? AND edit_key_hash = ? AND ${CURRENT_PERIOD}`;

interface ConsignmentRow {
  id: string;
  period: string;
  nick: string;
  star_code: string;
  uid: string;
  entry: string;
  created_at: number;
  updated_at: number;
}

interface ConsignmentListing {
  id: string;
  period: string;
  profile: Publisher;
  entry: ConsignmentInput;
  createdAt: number;
  updatedAt: number;
}

function fromRow(row: ConsignmentRow): ConsignmentListing {
  return {
    id: row.id,
    period: row.period,
    profile: { nick: row.nick, starCode: row.star_code, uid: row.uid },
    entry: JSON.parse(row.entry) as ConsignmentInput,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function consignmentPeriodChanged(): HttpError {
  return new HttpError(409, "PERIOD_CHANGED", "寄售架已刷新，请重新载入后再操作");
}

function missingConsignmentTable(error: unknown): boolean {
  return error instanceof Error && /\bno such table: (?:main\.)?market_consignments(?=$|[:\s])/.test(error.message);
}

export function isConsignmentId(id: string): boolean {
  return /^[A-Za-z0-9_-]{16}$/.test(id);
}

export async function listConsignments(
  db: D1Database,
  period: string,
  soldOutIds: ReadonlySet<string> = new Set(),
): Promise<ConsignmentListing[]> {
  try {
    const { results } = await db.prepare(`
      SELECT ${PUBLIC_COLUMNS} FROM market_consignments WHERE period = ?
      AND id NOT IN (SELECT value FROM json_each(?))
      ORDER BY updated_at DESC, id DESC LIMIT ?
    `).bind(period, JSON.stringify([...soldOutIds]), PUBLIC_LIMIT).all<ConsignmentRow>();
    return results.map(fromRow);
  } catch (error) {
    // 全新数据库在首次寄售写入前没有寄售表，公开读取无需建表。
    if (missingConsignmentTable(error)) return [];
    throw error;
  }
}

export async function hasCurrentConsignment(db: D1Database, id: string, { period, resetAt }: PeriodInfo): Promise<boolean> {
  try {
    return (await db.prepare(`SELECT 1 FROM market_consignments WHERE id = ? AND period = ? AND ${CURRENT_PERIOD}`)
      .bind(id, period, Date.parse(resetAt)).first()) !== null;
  } catch (error) {
    if (missingConsignmentTable(error)) return false;
    throw error;
  }
}

export async function deleteSoldOutConsignments(
  db: D1Database,
  { period, resetAt }: PeriodInfo,
  ids: ReadonlySet<string>,
  threshold: number,
): Promise<void> {
  const matching = `SELECT id FROM market_consignments
    WHERE period = ? AND id IN (SELECT value FROM json_each(?)) AND ${CURRENT_PERIOD}`;
  const params = [period, JSON.stringify([...ids]), Date.parse(resetAt)];
  try {
    // 保留 KV 标记时，前置读取可以跳过只有旧标记的批次，无需发删除请求。
    const pending = await db.prepare(`SELECT count(*) AS total FROM (${matching} LIMIT ?)`)
      .bind(...params, threshold).first<number>("total");
    if (pending === null || pending < threshold) return;

    // 同一条语句内冻结候选集并复核阈值。并发批次先删掉的记录不会再计入阈值。
    await db.prepare(`
      WITH candidates AS MATERIALIZED (${matching})
      DELETE FROM market_consignments WHERE period = ?
      AND id IN (SELECT id FROM candidates) AND (SELECT count(*) FROM candidates) >= ?
    `).bind(...params, period, threshold).run();
  } catch (error) {
    if (!missingConsignmentTable(error)) throw error;
  }
}

export async function publishConsignments(
  db: D1Database,
  { period, resetAt }: PeriodInfo,
  profile: Publisher,
  entries: ConsignmentInput[],
  now: number,
): Promise<(ConsignmentListing & { editToken: string })[]> {
  await ensureConsignmentSchema(db);
  const listings = entries.map((entry) => ({
    id: randomId(), period, profile, entry, createdAt: now, updatedAt: now, editToken: randomId(24),
  }));
  const rows = await Promise.all(listings.map(async ({ id, entry, editToken }) => ({
    id, entry, editKeyHash: await sha256Hex(editToken),
  })));
  const [inserted] = await db.batch([
    db.prepare(`
      INSERT INTO market_consignments (${PUBLIC_COLUMNS}, identity, edit_key_hash)
      SELECT value ->> '$.id', ?, ?, ?, ?, value -> '$.entry', ?, ?, ?, value ->> '$.editKeyHash'
      FROM json_each(?) WHERE ${CURRENT_PERIOD}
    `).bind(period, profile.nick, profile.starCode, profile.uid, now, now, identityKey(profile),
      JSON.stringify(rows), Date.parse(resetAt)),
    db.prepare("DELETE FROM market_consignments WHERE period < ?").bind(period),
  ]);
  if (inserted.meta.changes === 0) throw consignmentPeriodChanged();
  return listings;
}

interface ConsignmentOwner {
  id: string;
  profile: Publisher;
  editToken: string;
}

async function ownedListingParams({ id, profile, editToken }: ConsignmentOwner, { period, resetAt }: PeriodInfo) {
  return [id, period, identityKey(profile), await sha256Hex(editToken), Date.parse(resetAt)];
}

function missingListing({ resetAt }: PeriodInfo): HttpError {
  if (Date.now() >= Date.parse(resetAt)) return consignmentPeriodChanged();
  return notFound("找不到可修改的寄售信息，可能已下架、刷新或缺少管理凭据");
}

export async function editConsignment(
  db: D1Database,
  period: PeriodInfo,
  owner: ConsignmentOwner,
  entry: ConsignmentInput,
  now: number,
): Promise<ConsignmentListing> {
  await ensureConsignmentSchema(db);
  const { nick, starCode, uid } = owner.profile;
  const row = await db.prepare(`
    UPDATE market_consignments SET nick = ?, star_code = ?, uid = ?, entry = ?, updated_at = MAX(updated_at + 1, ?)
    WHERE ${OWNED_LISTING} RETURNING ${PUBLIC_COLUMNS}
  `).bind(nick, starCode, uid, JSON.stringify(entry), now, ...await ownedListingParams(owner, period)).first<ConsignmentRow>();
  if (!row) throw missingListing(period);
  return fromRow(row);
}

export async function withdrawConsignment(db: D1Database, period: PeriodInfo, owner: ConsignmentOwner): Promise<void> {
  await ensureConsignmentSchema(db);
  const result = await db.prepare(`DELETE FROM market_consignments WHERE ${OWNED_LISTING}`)
    .bind(...await ownedListingParams(owner, period)).run();
  if (result.meta.changes === 0) throw missingListing(period);
}
