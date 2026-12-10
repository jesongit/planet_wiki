import type { D1Database } from "@cloudflare/workers-types";

export const CONSIGNMENT_ITEM_ID = "json_extract(entry, '$.itemId')";
export const CONSIGNMENT_SIZE_TAG = "COALESCE(json_extract(entry, '$.sizeTag'), '')";
export const CONSIGNMENT_SHINY = "COALESCE(json_extract(entry, '$.shiny'), 0)";
export const CONSIGNMENT_PRICE = "json_extract(entry, '$.priceMin')";

/** Pages Functions 无法运行时读取 SQL 文件，与寄售迁移保持一致。 */
const CONSIGNMENT_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS market_consignments (
  id TEXT PRIMARY KEY NOT NULL,
  period TEXT NOT NULL,
  identity TEXT NOT NULL,
  nick TEXT NOT NULL,
  star_code TEXT NOT NULL,
  uid TEXT NOT NULL,
  entry TEXT NOT NULL CHECK (json_valid(entry)),
  edit_key_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`,
  "CREATE INDEX IF NOT EXISTS market_consignments_period ON market_consignments (period, updated_at DESC, id DESC)",
  `CREATE INDEX IF NOT EXISTS market_consignments_group_quotes ON market_consignments
    (period, ${CONSIGNMENT_ITEM_ID}, ${CONSIGNMENT_SIZE_TAG}, ${CONSIGNMENT_SHINY}, ${CONSIGNMENT_PRICE}, updated_at DESC, id DESC)`,
];

const initialized = new WeakMap<D1Database, Promise<void>>();

async function applyMigration(db: D1Database): Promise<void> {
  const result = await db.prepare(`SELECT count(*) AS found FROM sqlite_master WHERE
    (type = 'table' AND name = 'market_consignments') OR
    (type = 'index' AND name IN ('market_consignments_period', 'market_consignments_group_quotes'))`).first<{ found: number }>();
  if (result?.found !== CONSIGNMENT_SCHEMA.length) {
    await db.batch(CONSIGNMENT_SCHEMA.map((sql) => db.prepare(sql)));
  }
}

/** 仅在进入寄售写入流程时检查并补建寄售表与索引。 */
export function ensureConsignmentSchema(db: D1Database): Promise<void> {
  const pending = initialized.get(db);
  if (pending) return pending;
  const migration = applyMigration(db).catch((error) => {
    initialized.delete(db);
    throw error;
  });
  initialized.set(db, migration);
  return migration;
}
