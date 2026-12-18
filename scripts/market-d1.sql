-- Only the new website market owns these tables. Leave legacy data untouched.
CREATE TABLE IF NOT EXISTS planet_market_v2 (
  bucket TEXT NOT NULL,
  part INTEGER NOT NULL,
  payload TEXT NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY (bucket, part)
);
CREATE INDEX IF NOT EXISTS planet_market_v2_expiry ON planet_market_v2(expires);
CREATE TABLE IF NOT EXISTS planet_limit_v2 (
  actor TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS planet_limit_v2_expiry ON planet_limit_v2(expires);
