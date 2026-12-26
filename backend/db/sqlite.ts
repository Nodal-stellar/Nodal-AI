/**
 * backend/db/sqlite.ts
 *
 * SQLite handle and queries for Nodal AI.
 * This is the ONLY place where better-sqlite3 is accessed directly.
 */

import Database from 'better-sqlite3';
import { createHash, randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import type { AgentResult } from '../agent';
import { config } from '../config';
import type {
  ApprovalAuditRow,
  AuditEntry,
  AuditEventType,
  AuditRow,
  IdempotencyClaim,
  PendingApproval,
  PersistedResult,
  SpendingRecord,
  SpendingReservation,
  SpendingExportFilter,
  SpendingExportRow,
  TrackedSpendingRecord,
} from '../persistence';
import type { SignedPaymentReceipt } from '../receipts';
import { AUDIT_GENESIS_HASH, computeAuditHash } from '../persistence';
import type { Trigger, TriggerSource } from '../triggers';
import { migrateSqlite } from './migrate';
import type { ReserveSpendingOptions } from './storage';

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!_db) {
    const dbPath = config.DB_PATH;
    // No path means a private temporary database (better-sqlite3's default).
    if (dbPath && dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    _db = new Database(dbPath);
    _db.pragma('journal_mode = WAL');
    _db.pragma('foreign_keys = ON');
    _db.pragma('busy_timeout = 5000');
    migrateSqlite(_db);
  }
  return _db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

export function probeDb(): void {
  getDb().prepare('SELECT 1').get();
}

export function _setDb(db: Database.Database | null): void {
  _db = db;
  if (db) migrateSqlite(db);
}

// ─── Results ──────────────────────────────────────────────────────────────────

export function saveResult(result: PersistedResult): void {
  getDb()
    .prepare(
      `INSERT INTO agent_results (timestamp, taskType, success, data, error, correlationId, errorType, durationMs)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      result.timestamp,
      result.taskType,
      result.success ? 1 : 0,
      result.data !== undefined ? JSON.stringify(result.data) : null,
      result.error ?? null,
      result.correlationId ?? null,
      result.errorType ?? null,
      result.durationMs ?? null
    );
}

/**
 * Drop agent_results rows older than `beforeIso` (#963). ISO-8601 timestamps
 * compare correctly as plain strings, so no numeric conversion is needed.
 */
export function pruneResults(beforeIso: string): number {
  return getDb().prepare(`DELETE FROM agent_results WHERE timestamp < ?`).run(beforeIso).changes;
}

export function getResults(limit = 100, offset = 0): PersistedResult[] {
  const rows = getDb()
    .prepare(
      `SELECT timestamp, taskType, success, data, error, correlationId, errorType, durationMs
       FROM agent_results
       ORDER BY timestamp DESC, id DESC
       LIMIT ? OFFSET ?`
    )
    .all(limit, offset) as Array<{
    timestamp: string;
    taskType: string;
    success: number;
    data: string | null;
    error: string | null;
    correlationId: string | null;
    errorType: string | null;
    durationMs: number | null;
  }>;

  return rows.map((r) => ({
    timestamp: r.timestamp,
    taskType: r.taskType,
    success: r.success === 1,
    data: r.data !== null ? (JSON.parse(r.data) as unknown) : undefined,
    ...(r.error !== null ? { error: r.error } : {}),
    ...(r.correlationId !== null ? { correlationId: r.correlationId } : {}),
    ...(r.errorType !== null ? { errorType: r.errorType } : {}),
    ...(r.durationMs !== null ? { durationMs: r.durationMs } : {}),
  }));
}

// ─── Audit ────────────────────────────────────────────────────────────────────

export function appendAuditEntry(entry: AuditEntry): AuditRow {
  const db = getDb();
  const append = db.transaction((): AuditRow => {
    const lastRow = db
      .prepare(`SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1`)
      .get() as { hash: string } | undefined;
    const prevHash = lastRow?.hash ?? AUDIT_GENESIS_HASH;
    const hash = computeAuditHash(prevHash, entry);

    const info = db
      .prepare(
        `INSERT INTO audit_log
           (ts, correlationId, taskType, txHash, envelopeHash, destination, asset, amount,
            eventType, actor, detail, prevHash, hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.ts,
        entry.correlationId ?? null,
        entry.taskType,
        // Decision entries (#1022) have no transaction; the column is NOT NULL.
        entry.txHash ?? '',
        entry.envelopeHash ?? null,
        entry.destination ?? null,
        entry.asset ?? null,
        entry.amount ?? null,
        entry.eventType ?? 'tx_signed',
        entry.actor ?? null,
        entry.detail ?? null,
        prevHash,
        hash
      );

    return {
      id: Number(info.lastInsertRowid),
      prevHash,
      hash,
      ...entry,
      eventType: entry.eventType ?? 'tx_signed',
    };
  });

  return append.immediate();
}

export function getAuditLog(db: Database.Database = getDb()): AuditRow[] {
  const rows = db
    .prepare(
      `SELECT id, ts, correlationId, taskType, txHash, envelopeHash, destination, asset, amount,
              eventType, actor, detail, prevHash, hash
       FROM audit_log ORDER BY id ASC`
    )
    .all() as Array<{
    id: number;
    ts: string;
    correlationId: string | null;
    taskType: string;
    txHash: string | null;
    envelopeHash: string | null;
    destination: string | null;
    asset: string | null;
    amount: string | null;
    eventType: AuditEventType;
    actor: string | null;
    detail: string | null;
    prevHash: string;
    hash: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    ts: r.ts,
    ...(r.correlationId !== null ? { correlationId: r.correlationId } : {}),
    taskType: r.taskType,
    ...(r.txHash ? { txHash: r.txHash } : {}),
    ...(r.envelopeHash !== null ? { envelopeHash: r.envelopeHash } : {}),
    ...(r.destination !== null ? { destination: r.destination } : {}),
    ...(r.asset !== null ? { asset: r.asset } : {}),
    ...(r.amount !== null ? { amount: r.amount } : {}),
    eventType: r.eventType,
    ...(r.actor !== null ? { actor: r.actor } : {}),
    ...(r.detail !== null ? { detail: r.detail } : {}),
    prevHash: r.prevHash,
    hash: r.hash,
  }));
}

// ─── Agent State ──────────────────────────────────────────────────────────────

export function saveAgentState(key: string, value: string): void {
  getDb()
    .prepare(`INSERT OR REPLACE INTO agent_state (key, value) VALUES (?, ?)`)
    .run(key, value);
}

export function loadAgentState(key: string): string | undefined {
  const row = getDb().prepare(`SELECT value FROM agent_state WHERE key = ?`).get(key) as
    | { value: string }
    | undefined;
  return row?.value;
}

/**
 * Every agent-state entry whose key starts with `prefix`. Used by the MPP
 * session sweeper to find channels without knowing their ids up front.
 */
export function listAgentStateByPrefix(prefix: string): Array<{ key: string; value: string }> {
  return getDb()
    .prepare(`SELECT key, value FROM agent_state WHERE substr(key, 1, ?) = ?`)
    .all(prefix.length, prefix) as Array<{ key: string; value: string }>;
}

// ─── Spending ─────────────────────────────────────────────────────────────────

export function saveSpendingRecord(record: SpendingRecord): void {
  getDb()
    .prepare(`INSERT INTO spending_records (amount, timestamp) VALUES (?, ?)`)
    .run(record.amount, record.timestamp);
}

export function loadSpendingRecords(sinceMs: number): SpendingRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT amount, timestamp FROM spending_records
       WHERE timestamp >= ? ORDER BY timestamp ASC`
    )
    .all(sinceMs) as Array<{ amount: number; timestamp: number }>;
  return rows.map((r) => ({ amount: r.amount, timestamp: r.timestamp }));
}

export function pruneSpendingRecords(cutoffMs: number): void {
  getDb().prepare(`DELETE FROM spending_records WHERE timestamp < ?`).run(cutoffMs);
}

export function clearSpendingRecords(): void {
  getDb().prepare(`DELETE FROM spending_records`).run();
}

export function deleteSpendingRecord(id: number): void {
  getDb().prepare(`DELETE FROM spending_records WHERE id = ?`).run(id);
}

export function saveTrackedSpendingRecord(
  record: TrackedSpendingRecord & { assetKey: string }
): void {
  getDb()
    .prepare(
      `INSERT INTO spending_records (amount, timestamp, reservation_id, asset_key, stroops, category, agent_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      Number(record.stroops) / 10_000_000,
      record.timestamp,
      record.id,
      record.assetKey,
      record.stroops.toString(),
      record.category ?? null,
      record.agentId ?? null
    );
}

export function getSpendingRecordsSince(sinceMs: number): TrackedSpendingRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT id, amount, timestamp, reservation_id, asset_key, stroops, category, agent_id
       FROM spending_records
       WHERE timestamp >= ?
       ORDER BY timestamp ASC`
    )
    .all(sinceMs) as Array<{
    id: number;
    amount: number;
    timestamp: number;
    reservation_id: string | null;
    asset_key: string | null;
    stroops: string | null;
    category: string | null;
    agent_id: string | null;
  }>;

  return rows.map((r) => ({
    id: r.reservation_id ?? `legacy-${r.id}`,
    assetKey: r.asset_key,
    stroops: r.stroops !== null ? BigInt(r.stroops) : BigInt(Math.round(r.amount * 10_000_000)),
    timestamp: r.timestamp,
    ...(r.category !== null ? { category: r.category } : {}),
    ...(r.agent_id !== null ? { agentId: r.agent_id } : {}),
  }));
}

export function deleteTrackedSpendingRecord(reservationId: string): void {
  getDb().prepare(`DELETE FROM spending_records WHERE reservation_id = ?`).run(reservationId);
}

export function reserveSpendingRecord(
  optsOrAmount: ReserveSpendingOptions | number,
  limit?: number,
  sinceMs?: number,
  now?: number
): SpendingReservation {
  const opts: ReserveSpendingOptions =
    typeof optsOrAmount === 'object'
      ? optsOrAmount
      : {
          assetKey: 'USDC',
          amountStroops: BigInt(Math.round(optsOrAmount * 10_000_000)),
          limitStroops: BigInt(Math.round((limit ?? 0) * 10_000_000)),
          sinceMs: sinceMs ?? 0,
          now: now ?? Date.now(),
        };

  const db = getDb();
  const reserve = db.transaction((): SpendingReservation => {
    const rows = db
      .prepare(`SELECT stroops, amount, asset_key FROM spending_records WHERE timestamp >= ?`)
      .all(opts.sinceMs) as Array<{
      stroops: string | null;
      amount: number;
      asset_key: string | null;
    }>;

    let currentTotalStroops = 0n;
    for (const row of rows) {
      const rowAsset = row.asset_key ?? 'USDC';
      if (rowAsset === opts.assetKey) {
        if (row.stroops != null) {
          currentTotalStroops += BigInt(row.stroops);
        } else {
          currentTotalStroops += BigInt(Math.round(row.amount * 10_000_000));
        }
      }
    }

    const totalStroops = currentTotalStroops + opts.amountStroops;
    if (totalStroops > opts.limitStroops) {
      throw new Error(
        `Cumulative spending ${Number(totalStroops) / 10_000_000} exceeds limit ${
          Number(opts.limitStroops) / 10_000_000
        }`
      );
    }

    const resId = randomUUID();
    const timestamp = opts.now ?? Date.now();
    const info = db
      .prepare(
        `INSERT INTO spending_records (amount, timestamp, reservation_id, asset_key, stroops)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        Number(opts.amountStroops) / 10_000_000,
        timestamp,
        resId,
        opts.assetKey,
        opts.amountStroops.toString()
      );

    return {
      id: Number(info.lastInsertRowid),
      total: Number(totalStroops) / 10_000_000,
      totalStroops,
    };
  });

  return reserve.immediate();
}

// ─── Approvals ────────────────────────────────────────────────────────────────

type ApprovalRow = Omit<PendingApproval, 'payload'> & { payload: string };

function toPendingApproval(row: ApprovalRow): PendingApproval {
  return { ...row, payload: JSON.parse(row.payload) };
}

export function savePendingApproval(
  approval: Omit<PendingApproval, 'status' | 'decidedAt' | 'decidedBy'>
): void {
  getDb()
    .prepare(
      `INSERT INTO pending_approvals
         (id, taskType, payload, amount, correlationId, status, createdAt, expiresAt, decidedAt)
       VALUES
         (@id, @taskType, @payload, @amount, @correlationId, 'pending_approval', @createdAt,
          @expiresAt, NULL)`
    )
    .run({ ...approval, payload: JSON.stringify(approval.payload ?? null) });
}

export function getPendingApproval(id: string): PendingApproval | undefined {
  const row = getDb().prepare(`SELECT * FROM pending_approvals WHERE id = ?`).get(id) as
    | ApprovalRow
    | undefined;
  return row ? toPendingApproval(row) : undefined;
}

export function listPendingApprovals(): PendingApproval[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM pending_approvals WHERE status = 'pending_approval' ORDER BY createdAt ASC`
    )
    .all() as ApprovalRow[];
  return rows.map(toPendingApproval);
}

export function decideApproval(
  id: string,
  decision: 'approved' | 'denied',
  now: number = Date.now(),
  decidedBy: string | null = null
): boolean {
  const db = getDb();
  const decide = db.transaction((): boolean => {
    const info = db
      .prepare(
        `UPDATE pending_approvals SET status = ?, decidedAt = ?, decidedBy = ?
         WHERE id = ? AND status = 'pending_approval' AND expiresAt > ?`
      )
      .run(decision, now, decidedBy, id, now);
    if (info.changes !== 1) return false;
    db.prepare(`INSERT INTO approval_audit_log (approvalId, decision, ts) VALUES (?, ?, ?)`).run(
      id,
      decision,
      now
    );
    // The vote tally (if any) only mattered while this approval was pending.
    db.prepare(`DELETE FROM approval_votes WHERE approvalId = ?`).run(id);
    return true;
  });
  return decide();
}

/**
 * Record a distinct approver's "approve" vote for a held task (#954), for
 * amounts above APPROVAL_MULTI_APPROVER_THRESHOLD. A second vote from the
 * same approver is a no-op — it does not count twice.
 *
 * @returns the number of distinct approvers who have voted so far.
 */
export function recordApprovalVote(id: string, approver: string, now: number = Date.now()): number {
  const db = getDb();
  const vote = db.transaction((): number => {
    db.prepare(
      `INSERT OR IGNORE INTO approval_votes (approvalId, approver, decidedAt) VALUES (?, ?, ?)`
    ).run(id, approver, now);
    const { count } = db
      .prepare(`SELECT COUNT(*) AS count FROM approval_votes WHERE approvalId = ?`)
      .get(id) as { count: number };
    return count;
  });
  return vote();
}

/** Names of every approver who has voted "approve" on a held task so far. */
export function getApprovalVotes(id: string): string[] {
  const rows = getDb()
    .prepare(`SELECT approver FROM approval_votes WHERE approvalId = ? ORDER BY decidedAt ASC`)
    .all(id) as Array<{ approver: string }>;
  return rows.map((r) => r.approver);
}

/**
 * Drop `pending_approvals` rows that reached a terminal state (approved,
 * denied or expired) before `beforeMs` (#963). Still-pending rows are never
 * touched, and `approval_audit_log` — the decision trail — is left intact.
 */
export function pruneDecidedApprovals(beforeMs: number): number {
  return getDb()
    .prepare(`DELETE FROM pending_approvals WHERE status != 'pending_approval' AND decidedAt < ?`)
    .run(beforeMs).changes;
}

export function expirePendingApprovals(now: number = Date.now()): string[] {
  const db = getDb();
  const expire = db.transaction((): string[] => {
    const rows = db
      .prepare(
        `SELECT id FROM pending_approvals WHERE status = 'pending_approval' AND expiresAt <= ?`
      )
      .all(now) as Array<{ id: string }>;
    const update = db.prepare(
      `UPDATE pending_approvals SET status = 'expired', decidedAt = ? WHERE id = ?`
    );
    const audit = db.prepare(
      `INSERT INTO approval_audit_log (approvalId, decision, ts) VALUES (?, 'expired', ?)`
    );
    const clearVotes = db.prepare(`DELETE FROM approval_votes WHERE approvalId = ?`);
    for (const { id } of rows) {
      update.run(now, id);
      audit.run(id, now);
      clearVotes.run(id);
    }
    return rows.map((r) => r.id);
  });
  return expire();
}

export function getApprovalAuditLog(): ApprovalAuditRow[] {
  return getDb()
    .prepare(`SELECT approvalId, decision, ts FROM approval_audit_log ORDER BY id ASC`)
    .all() as ApprovalAuditRow[];
}

// ─── Idempotency ──────────────────────────────────────────────────────────────

function computePayloadHash(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function getIdempotencyResult(
  key: string,
  payload: unknown
): AgentResult | { conflict: true } | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT payloadHash, taskType, status, result, expiresAt
       FROM idempotency_keys WHERE key = ?`
    )
    .get(key) as
    | {
        payloadHash: string;
        taskType: string;
        status: string;
        result: string;
        expiresAt: number;
      }
    | undefined;

  if (!row) return null;

  if (Date.now() > row.expiresAt) {
    db.prepare(`DELETE FROM idempotency_keys WHERE key = ?`).run(key);
    return null;
  }

  const payloadHash = computePayloadHash(payload);
  if (row.payloadHash !== payloadHash) {
    return { conflict: true };
  }

  return JSON.parse(row.result) as AgentResult;
}

export function saveIdempotencyResult(
  key: string,
  taskType: string,
  payload: unknown,
  result: AgentResult
): void {
  const db = getDb();
  const now = Date.now();
  const expiresAt = now + 24 * 60 * 60 * 1000;

  db.prepare(
    `INSERT OR REPLACE INTO idempotency_keys
       (key, payloadHash, taskType, status, result, createdAt, expiresAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    key,
    computePayloadHash(payload),
    taskType,
    result.success ? 'success' : 'failure',
    JSON.stringify(result),
    now,
    expiresAt
  );
}

/**
 * Atomically claim an idempotency key before executing (#951).
 *
 * Inserts an `in_progress` row with `ON CONFLICT DO NOTHING`; only the request
 * whose insert lands owns the key and may execute. Others see the existing row:
 * a different payload is a conflict, a live in_progress row means another
 * request is executing, and a final row is returned as the cached result.
 * Expired rows (including stale in_progress claims) are removed first.
 */
export function claimIdempotencyKey(
  key: string,
  taskType: string,
  payload: unknown,
  inProgressTtlMs: number = IDEMPOTENCY_IN_PROGRESS_TTL_MS
): IdempotencyClaim {
  const db = getDb();
  const now = Date.now();
  const payloadHash = computePayloadHash(payload);

  db.prepare(`DELETE FROM idempotency_keys WHERE key = ? AND expiresAt < ?`).run(key, now);

  const inserted = db
    .prepare(
      `INSERT INTO idempotency_keys
         (key, payloadHash, taskType, status, result, createdAt, expiresAt)
       VALUES (?, ?, ?, 'in_progress', '{}', ?, ?)
       ON CONFLICT(key) DO NOTHING`
    )
    .run(key, payloadHash, taskType, now, now + inProgressTtlMs);
  if (inserted.changes > 0) return { status: 'claimed' };

  const row = db
    .prepare(`SELECT payloadHash, status, result FROM idempotency_keys WHERE key = ?`)
    .get(key) as { payloadHash: string; status: string; result: string } | undefined;

  // Row vanished between insert and select (released concurrently) — retry once.
  if (!row) return claimIdempotencyKey(key, taskType, payload, inProgressTtlMs);
  if (row.payloadHash !== payloadHash) return { status: 'conflict' };
  if (row.status === 'in_progress') return { status: 'in_progress' };
  return { status: 'cached', result: JSON.parse(row.result) as AgentResult };
}

/**
 * Release an in_progress claim without caching a result, so a retry with the
 * same key re-executes (used for transient failures, #950). Final results are
 * never deleted by this call.
 */
export function releaseIdempotencyKey(key: string): void {
  getDb()
    .prepare(`DELETE FROM idempotency_keys WHERE key = ? AND status = 'in_progress'`)
    .run(key);
}

export function pruneIdempotencyKeys(now: number = Date.now()): number {
  const info = getDb()
    .prepare(`DELETE FROM idempotency_keys WHERE expiresAt < ?`)
    .run(now);
  return info.changes;
}

// ─── Triggers ─────────────────────────────────────────────────────────────────

export function saveTrigger(trigger: Trigger): void {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO triggers (id, source, filter, task, enabled, created_at, last_fired_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      trigger.id,
      trigger.source,
      JSON.stringify(trigger.filter),
      JSON.stringify(trigger.task),
      trigger.enabled ? 1 : 0,
      trigger.createdAt,
      trigger.lastFiredAt ?? null
    );
}

export function loadTriggers(): Trigger[] {
  try {
    const rows = getDb()
      .prepare('SELECT * FROM triggers')
      .all() as Array<{
      id: string;
      source: string;
      filter: string;
      task: string;
      enabled: number;
      created_at: string;
      last_fired_at: string | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      source: row.source as TriggerSource,
      filter: JSON.parse(row.filter),
      task: JSON.parse(row.task),
      enabled: row.enabled === 1,
      createdAt: row.created_at,
      ...(row.last_fired_at !== null ? { lastFiredAt: row.last_fired_at } : {}),
    }));
  } catch {
    return [];
  }
}

export function recordTriggerFired(triggerId: string, eventId: string): boolean {
  const key = `trigger:${triggerId}:event:${eventId}`;
  const info = getDb()
    .prepare('INSERT OR IGNORE INTO trigger_events (key, fired_at) VALUES (?, ?)')
    .run(key, new Date().toISOString());
  return info.changes === 1;
}

/** Drop trigger_events dedupe rows fired before `beforeIso` (#963). */
export function pruneTriggerEvents(beforeIso: string): number {
  return getDb().prepare('DELETE FROM trigger_events WHERE fired_at < ?').run(beforeIso).changes;
}

export function deleteTrigger(id: string): void {
  getDb().prepare('DELETE FROM triggers WHERE id = ?').run(id);
}

// ─── X402 Rate Records ────────────────────────────────────────────────────────

export function saveX402RateRecord(timestamp: number): void {
  getDb().prepare(`INSERT INTO x402_rate_records (timestamp) VALUES (?)`).run(timestamp);
}

export function loadX402RateRecords(sinceMs: number): number[] {
  const rows = getDb()
    .prepare(
      `SELECT timestamp FROM x402_rate_records
       WHERE timestamp >= ? ORDER BY timestamp ASC`
    )
    .all(sinceMs) as Array<{ timestamp: number }>;
  return rows.map((r) => r.timestamp);
}

export function pruneX402RateRecords(cutoffMs: number): void {
  getDb().prepare(`DELETE FROM x402_rate_records WHERE timestamp < ?`).run(cutoffMs);
}

export function clearX402RateRecords(): void {
  getDb().prepare(`DELETE FROM x402_rate_records`).run();
}

// ─── Signed payment receipts (#1147) ─────────────────────────────────────────

export function saveReceipt(signed: SignedPaymentReceipt): void {
  const { receipt } = signed;
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO payment_receipts
         (id, tx_hash, issued_at, signer, category, agent_id, approval_id, json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      receipt.id,
      receipt.txHash,
      receipt.issuedAt,
      signed.signer,
      receipt.category ?? null,
      receipt.agentId ?? null,
      receipt.approvalId ?? null,
      JSON.stringify(signed)
    );
}

export function getReceipt(id: string): SignedPaymentReceipt | undefined {
  const row = getDb()
    .prepare(`SELECT json FROM payment_receipts WHERE id = ?`)
    .get(id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as SignedPaymentReceipt) : undefined;
}

export function getReceiptByTxHash(txHash: string): SignedPaymentReceipt | undefined {
  const row = getDb()
    .prepare(`SELECT json FROM payment_receipts WHERE tx_hash = ? ORDER BY issued_at DESC LIMIT 1`)
    .get(txHash) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as SignedPaymentReceipt) : undefined;
}

export function listReceipts(limit = 50, offset = 0): SignedPaymentReceipt[] {
  const rows = getDb()
    .prepare(`SELECT json FROM payment_receipts ORDER BY issued_at DESC LIMIT ? OFFSET ?`)
    .all(limit, offset) as Array<{ json: string }>;
  return rows.map((r) => JSON.parse(r.json) as SignedPaymentReceipt);
}

// ─── Accounting export (#1148) ───────────────────────────────────────────────

function normalizeFromBound(from: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(from) ? `${from}T00:00:00.000Z` : from;
}

function normalizeToBound(to: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to;
}

export function getSpendingExportRows(
  filter: SpendingExportFilter = {},
  db: Database.Database = getDb()
): SpendingExportRow[] {
  const clauses: string[] = [
    `(a.eventType IS NULL OR a.eventType = 'tx_signed')`,
    `a.amount IS NOT NULL`,
    `a.amount != ''`,
  ];
  const params: unknown[] = [];

  if (filter.from) {
    clauses.push(`a.ts >= ?`);
    params.push(normalizeFromBound(filter.from));
  }
  if (filter.to) {
    clauses.push(`a.ts <= ?`);
    params.push(normalizeToBound(filter.to));
  }

  const rows = db
    .prepare(
      `SELECT a.ts, a.asset, a.amount, a.destination, a.taskType, a.txHash, a.detail,
              r.category AS receiptCategory, r.approval_id AS receiptApprovalId, r.agent_id AS receiptAgentId
       FROM audit_log a
       LEFT JOIN payment_receipts r ON r.tx_hash = a.txHash AND a.txHash != ''
       WHERE ${clauses.join(' AND ')}
       ORDER BY a.ts ASC, a.id ASC`
    )
    .all(...params) as Array<{
    ts: string;
    asset: string | null;
    amount: string;
    destination: string | null;
    taskType: string;
    txHash: string | null;
    detail: string | null;
    receiptCategory: string | null;
    receiptApprovalId: string | null;
    receiptAgentId: string | null;
  }>;

  const out: SpendingExportRow[] = [];
  for (const r of rows) {
    let detail: Record<string, unknown> = {};
    if (r.detail) {
      try {
        const parsed = JSON.parse(r.detail);
        if (parsed && typeof parsed === 'object') detail = parsed as Record<string, unknown>;
      } catch {
        // ignore non-JSON detail
      }
    }
    const category =
      r.receiptCategory ?? (typeof detail.category === 'string' ? detail.category : '');
    const agentId =
      r.receiptAgentId ?? (typeof detail.agentId === 'string' ? detail.agentId : '');

    if (filter.category && category !== filter.category) continue;
    if (filter.agentId && agentId !== filter.agentId) continue;

    out.push({
      date: r.ts,
      asset: r.asset ?? 'XLM',
      amount: r.amount,
      fiatValue: typeof detail.fiatValue === 'string' ? detail.fiatValue : '',
      destination: r.destination ?? '',
      memo: typeof detail.memo === 'string' ? detail.memo : '',
      taskType: r.taskType,
      category,
      txHash: r.txHash ?? '',
      approvalId:
        r.receiptApprovalId ?? (typeof detail.approvalId === 'string' ? detail.approvalId : ''),
    });
  }
  return out;
}
