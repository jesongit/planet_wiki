import type { D1Database } from "@cloudflare/workers-types";

/** Pages Functions 无法运行时读取文件，与 migrations/0001_market_consignments.sql 保持一致。 */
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
];

const initialized = new WeakMap<D1Database, Promise<void>>();

async function applyMigration(db: D1Database): Promise<void> {
  const result = await db.prepare(`SELECT count(*) AS found FROM sqlite_master WHERE
    (type = 'table' AND name = 'market_consignments') OR
    (type = 'index' AND name = 'market_consignments_period')`).first<{ found: number }>();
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
