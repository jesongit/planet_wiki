CREATE TABLE IF NOT EXISTS market_posts (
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
