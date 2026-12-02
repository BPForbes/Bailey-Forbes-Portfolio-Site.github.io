-- D1 schema for portfolio-newsletter. Apply once by hand:
--   npx wrangler d1 execute portfolio-newsletter --remote --file newsletter-worker/schema.sql --config newsletter-worker/wrangler.jsonc
-- Holds addresses only. No name, IP address or token is stored.

CREATE TABLE IF NOT EXISTS subscribers (
  email                TEXT PRIMARY KEY,
  status               TEXT NOT NULL CHECK (status IN ('pending', 'confirmed')),
  created_at           TEXT NOT NULL,
  confirmation_sent_at TEXT NOT NULL,
  confirmed_at         TEXT
);

CREATE INDEX IF NOT EXISTS subscribers_status ON subscribers (status);

-- One row per announced migration, so a repeated sync never emails twice.
CREATE TABLE IF NOT EXISTS sent_events (
  id         TEXT PRIMARY KEY,
  sent_at    TEXT NOT NULL,
  recipients INTEGER NOT NULL
);
