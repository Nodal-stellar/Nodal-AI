-- 008_audit_event_type.sql (SQLite)
--
-- Structured decision entries in the audit log (#1022). Besides signed
-- transactions (`tx_signed`), the hash chain now records the decisions that
-- lead to them: approval_decided, agent_paused, agent_resumed, trigger_fired
-- and plan_confirmed.
--
--   eventType  what the entry records; rows written before this migration
--              are signed transactions and default to 'tx_signed'.
--   actor      who decided: an approver name, 'admin', 'trigger:<id>',
--              'plan:<id>'.
--   detail     decision details as JSON.
--
-- Decision entries have no transaction and store an empty txHash.

ALTER TABLE audit_log ADD COLUMN eventType TEXT NOT NULL DEFAULT 'tx_signed';
ALTER TABLE audit_log ADD COLUMN actor TEXT;
ALTER TABLE audit_log ADD COLUMN detail TEXT;
