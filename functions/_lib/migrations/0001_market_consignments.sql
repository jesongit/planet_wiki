CREATE TABLE IF NOT EXISTS market_consignments (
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
);
CREATE INDEX IF NOT EXISTS market_consignments_period ON market_consignments (period, updated_at DESC, id DESC);
