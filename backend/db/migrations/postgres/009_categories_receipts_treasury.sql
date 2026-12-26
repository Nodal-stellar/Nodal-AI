-- 009_categories_receipts_treasury.sql (Postgres)
--
-- Spend categories (#1149), multi-agent treasury attribution (#1154),
-- and signed payment receipts (#1147).

ALTER TABLE spending_records ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE spending_records ADD COLUMN IF NOT EXISTS agent_id TEXT;

CREATE INDEX IF NOT EXISTS idx_spending_records_category
  ON spending_records (category);

CREATE INDEX IF NOT EXISTS idx_spending_records_agent_id
  ON spending_records (agent_id);

CREATE TABLE IF NOT EXISTS payment_receipts (
  id          TEXT PRIMARY KEY,
  tx_hash     TEXT NOT NULL,
  issued_at   TEXT NOT NULL,
  signer      TEXT NOT NULL,
  category    TEXT,
  agent_id    TEXT,
  approval_id TEXT,
  json        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_receipts_tx_hash
  ON payment_receipts (tx_hash);
