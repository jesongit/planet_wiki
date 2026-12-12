import type { D1Database } from "@cloudflare/workers-types";

/** Workers 无法读取 SQL 文件，内嵌内容与同目录的 schema.sql 保持一致。 */
export const SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS market_posts (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('crops', 'shop')),
  period TEXT NOT NULL,
  identity TEXT NOT NULL,
  nick TEXT NOT NULL DEFAULT '',
  star_code TEXT NOT NULL DEFAULT '',
  uid TEXT NOT NULL DEFAULT '',
  profile_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (channel, period, identity)
);
CREATE INDEX IF NOT EXISTS market_posts_period ON market_posts (channel, period, updated_at DESC);

CREATE TABLE IF NOT EXISTS market_items (
  id TEXT NOT NULL UNIQUE,
  post_id TEXT NOT NULL REFERENCES market_posts(id) ON DELETE CASCADE,
  catalog_id INTEGER NOT NULL,
  price INTEGER,
  inside INTEGER NOT NULL DEFAULT 0 CHECK (inside IN (0, 1)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, catalog_id)
);
CREATE INDEX IF NOT EXISTS market_items_catalog ON market_items (catalog_id);

CREATE TABLE IF NOT EXISTS market_reports (
  post_id TEXT NOT NULL REFERENCES market_posts(id) ON DELETE CASCADE,
  catalog_id INTEGER NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, catalog_id, ip_hash)
);

CREATE TABLE IF NOT EXISTS market_likes (
  post_id TEXT NOT NULL,
  catalog_id INTEGER NOT NULL,
  ip_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, catalog_id, ip_hash),
  FOREIGN KEY (post_id, catalog_id) REFERENCES market_items(post_id, catalog_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
`;

const TABLES = ["market_posts", "market_items", "market_reports", "market_likes", "rate_limits"] as const;

// 只共享已完成的校验。正在进行的 D1 I/O 归发起请求所有，不能让并发请求继承它的失败。
let confirmed = false;

async function verify(db: D1Database): Promise<void> {
  const placeholders = TABLES.map(() => "?").join(",");
  const res = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${placeholders})`)
    .bind(...TABLES)
    .all<{ name: string }>();
  const names = new Set((res.results ?? []).map((r) => r.name));
  if (!TABLES.every((table) => names.has(table))) {
    // D1 的 db.exec() 按行拆句，会截断多行建表语句。
    await db.batch(statements().map((sql) => db.prepare(sql)));
  }
  const hasInside = async () => {
    const { results } = await db.prepare("PRAGMA table_info(market_items)").all<{ name: string }>();
    return results.some(({ name }) => name === "inside");
  };
  if (await hasInside()) return;
  try {
    await db.prepare("ALTER TABLE market_items ADD COLUMN inside INTEGER NOT NULL DEFAULT 0 CHECK (inside IN (0, 1))").run();
  } catch (error) {
    // 其它 isolate 可能已经完成了同一个迁移。
    if (!(await hasInside())) throw error;
  }
}

/** 按原顺序拆出完整建表语句。 */
export function statements(): string[] {
  return SCHEMA_SQL.split(";").map((sql) => sql.trim()).filter(Boolean);
}

/** 冷启动校验和迁移是幂等的，任一请求成功后即可复用结果。 */
export async function ensureSchema(db: D1Database): Promise<void> {
  if (confirmed) return;
  await verify(db);
  confirmed = true;
}

/** 仅供单测使用。 */
export function resetSchemaCache(): void {
  confirmed = false;
}
