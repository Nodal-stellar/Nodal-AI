-- 008_audit_event_type.sql (Postgres)
--
-- Structured decision entries in the audit log (#1022); see the SQLite
-- migration of the same number.

ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS "eventType" TEXT NOT NULL DEFAULT 'tx_signed';
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS actor TEXT;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS detail TEXT;
