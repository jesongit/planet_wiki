CREATE TABLE IF NOT EXISTS journal_share_v1 (
  ref TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journal_share_v1_expiry ON journal_share_v1(expires);

CREATE TABLE IF NOT EXISTS journal_rate_limit_v1 (
  actor TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS journal_rate_limit_v1_expiry ON journal_rate_limit_v1(expires);
