import type { D1Database } from "@cloudflare/workers-types";
import type { ConsignmentInput, ConsignmentSizeTag } from "../../src/lib/consignment.ts";
import {
  CONSIGNMENT_ITEM_ID, CONSIGNMENT_PRICE, CONSIGNMENT_SHINY, CONSIGNMENT_SIZE_TAG, ensureConsignmentSchema,
} from "./consignment-schema.ts";
import { randomId, sha256Hex } from "./crypto.ts";
import { HttpError, notFound } from "./http.ts";
import { identityKey } from "./merge.ts";
import type { PeriodInfo, Publisher } from "./types.ts";

const PUBLIC_LIMIT = 200;
const FIRST_QUOTE_PAGE = 5;
const NEXT_QUOTE_PAGE = 15;
const PUBLIC_COLUMNS = "id, period, nick, star_code, uid, entry, created_at, updated_at";
const VALID_GROUP_ENTRY = `json_type(entry, '$.itemId') = 'integer'
  AND ${CONSIGNMENT_ITEM_ID} BETWEEN 1 AND ${Number.MAX_SAFE_INTEGER}
  AND ${CONSIGNMENT_SIZE_TAG} IN ('', 'min', 'max') AND ${CONSIGNMENT_SHINY} IN (0, 1)
  AND json_type(entry, '$.priceMin') = 'integer'
  AND ${CONSIGNMENT_PRICE} BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}`;
const QUOTE_ORDER = "price ASC, updated_at DESC, id DESC";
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

interface ConsignmentGroupIndexRow {
  itemId: number;
  sizeTag: ConsignmentSizeTag | "";
  shiny: 0 | 1;
  count: number;
}

export interface ConsignmentGroupKey {
  key: string;
  itemId: number;
  sizeTag: ConsignmentSizeTag | "";
  shiny: 0 | 1;
}

export interface ConsignmentQuoteCursor {
  period: string;
  key: string;
  price: number;
  updatedAt: number;
  id: string;
}

interface ConsignmentQuoteRow extends ConsignmentRow {
  group_index: number;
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

export async function listConsignmentGroups(db: D1Database, period: string, soldOutIds: ReadonlySet<string>) {
  try {
    const { results } = await db.prepare(`
      SELECT ${CONSIGNMENT_ITEM_ID} AS itemId, ${CONSIGNMENT_SIZE_TAG} AS sizeTag,
        ${CONSIGNMENT_SHINY} AS shiny, count(*) AS count
      FROM market_consignments WHERE period = ?
      AND id NOT IN (SELECT value FROM json_each(?)) AND ${VALID_GROUP_ENTRY}
      GROUP BY itemId, sizeTag, shiny
      ORDER BY max(updated_at) DESC, itemId, CASE sizeTag WHEN '' THEN 0 WHEN 'min' THEN 1 ELSE 2 END, shiny
    `).bind(period, JSON.stringify([...soldOutIds])).all<ConsignmentGroupIndexRow>();
    return results.map(({ itemId, sizeTag, shiny, count }) => ({ itemId, sizeTag: sizeTag || null, shiny: shiny === 1, count }));
  } catch (error) {
    if (missingConsignmentTable(error)) return [];
    throw error;
  }
}

export async function listConsignmentQuotes(
  db: D1Database,
  period: string,
  soldOutIds: ReadonlySet<string>,
  groups: readonly ConsignmentGroupKey[],
  cursor: ConsignmentQuoteCursor | null,
) {
  const limit = cursor ? NEXT_QUOTE_PAGE : FIRST_QUOTE_PAGE;
  const afterCursor = cursor ? `AND ${CONSIGNMENT_PRICE} >= ?
    AND (${CONSIGNMENT_PRICE} > ? OR (updated_at, id) < (?, ?))` : "";
  const cursorParams = cursor ? [cursor.price, cursor.price, cursor.updatedAt, cursor.id] : [];
  const pages = groups.map(({ key }) => ({ key, listings: [] as ConsignmentListing[], nextCursor: null as string | null }));
  try {
    // 逐组用索引定位并取至多一页加一条 ID，再按主键读取这些记录。
    const { results } = await db.prepare(`
      WITH requested AS (
        SELECT key AS group_index, value ->> '$.itemId' AS item_id,
          value ->> '$.sizeTag' AS size_tag, value ->> '$.shiny' AS needs_shiny
        FROM json_each(?)
      ), sold_out(id) AS MATERIALIZED (SELECT value FROM json_each(?))
      SELECT group_index, ${PUBLIC_COLUMNS}, ${CONSIGNMENT_PRICE} AS price
      FROM requested JOIN market_consignments ON id IN (
        SELECT id FROM market_consignments WHERE period = ?
        AND ${CONSIGNMENT_ITEM_ID} = requested.item_id
        AND ${CONSIGNMENT_SIZE_TAG} = requested.size_tag AND ${CONSIGNMENT_SHINY} = requested.needs_shiny
        AND id NOT IN (SELECT id FROM sold_out) AND ${VALID_GROUP_ENTRY} ${afterCursor}
        ORDER BY ${CONSIGNMENT_PRICE}, updated_at DESC, id DESC LIMIT ?
      )
      ORDER BY group_index, ${QUOTE_ORDER}
    `).bind(JSON.stringify(groups), JSON.stringify([...soldOutIds]), period, ...cursorParams, limit + 1).all<ConsignmentQuoteRow>();
    for (const row of results) {
      const page = pages[row.group_index];
      if (page.listings.length < limit) page.listings.push(fromRow(row));
      else {
        const last = page.listings[limit - 1];
        const next: ConsignmentQuoteCursor = {
          period, key: page.key, price: last.entry.priceMin, updatedAt: last.updatedAt, id: last.id,
        };
        page.nextCursor = btoa(JSON.stringify(next)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
      }
    }
  } catch (error) {
    if (!missingConsignmentTable(error)) throw error;
  }
  return pages;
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
  // 同步行保留到换日，防止来源仍在售时再次导入已标记售罄的报价。
  const matching = `SELECT id FROM market_consignments
    WHERE period = ? AND id IN (SELECT value FROM json_each(?))
    AND edit_key_hash <> 'sync' AND ${CURRENT_PERIOD}`;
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
