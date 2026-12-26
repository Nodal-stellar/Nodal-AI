/**
 * backend/persistence.ts
 *
 * Persistence module for Nodal AI (#957).
 * Database operations delegate to the storage layer and backend/db/sqlite.ts.
 * Note: No direct database connection exists here; all connection
 * management resides exclusively in backend/db/.
 */

import { createHash } from 'crypto';
import type Database from 'better-sqlite3';
import type { AgentResult } from './agent';
import type { SignedPaymentReceipt } from './receipts';
import * as sqlite from './db/sqlite';
import { createLogger } from './utils/logger';

const auditLog = createLogger('audit');

// ─── Agent results ────────────────────────────────────────────────────────────

export type PersistedResult = AgentResult & { timestamp: string };

export function closeDb(): void {
  sqlite.closeDb();
}

export function probeDb(): void {
  sqlite.probeDb();
}

export function saveResult(result: PersistedResult): void {
  sqlite.saveResult(result);
}

/**
 * Drop agent_results rows older than `beforeIso` (#963). ISO-8601 timestamps
 * compare correctly as plain strings, so no numeric conversion is needed.
 */
export function pruneResults(beforeIso: string): number {
  return sqlite.pruneResults(beforeIso);
}

export function getResults(limit = 100, offset = 0): PersistedResult[] {
  return sqlite.getResults(limit, offset);
}

// ─── Cryptographic audit log (#243) ───────────────────────────────────────────

export const AUDIT_GENESIS_HASH = '0'.repeat(64);

/**
 * What an audit entry records (#1022): a signed transaction, or one of the
 * decisions that lead to transactions being signed or halted.
 */
export type AuditEventType =
  | 'tx_signed'
  | 'approval_decided'
  | 'agent_paused'
  | 'agent_resumed'
  | 'trigger_fired'
  | 'plan_confirmed'
  | 'mandate_verified';

export interface AuditEntry {
  ts: string;
  correlationId?: string;
  taskType: string;
  txHash?: string;
  envelopeHash?: string;
  destination?: string;
  asset?: string;
  amount?: string;
  /** Defaults to `tx_signed`, the only kind of entry written before #1022. */
  eventType?: AuditEventType;
  /** Who made the decision: an approver name, `admin`, `trigger:<id>`, `plan:<id>`. */
  actor?: string;
  /** Decision details as JSON, e.g. `{"approvalId":"…","decision":"approved"}`. */
  detail?: string;
}

export interface AuditRow extends AuditEntry {
  id: number;
  prevHash: string;
  hash: string;
}

export interface AuditVerification {
  ok: boolean;
  /** Rows verified before the first broken one (all rows when `ok`). */
  checked: number;
  /** Id of the first row that does not verify. */
  brokenAt?: number;
  reason?: string;
}

export function computeAuditHash(prevHash: string, entry: AuditEntry): string {
  const fields = [
    prevHash,
    entry.ts,
    entry.correlationId ?? '',
    entry.taskType,
    entry.txHash ?? '',
    entry.envelopeHash ?? '',
    entry.destination ?? '',
    entry.asset ?? '',
    entry.amount ?? '',
  ];

  // Rows written before #1022 are `tx_signed` with no actor or detail. Leaving
  // those fields out of their canonical form keeps their stored hashes valid;
  // every other row includes them, so changing any of them breaks the chain.
  const eventType = entry.eventType ?? 'tx_signed';
  if (eventType !== 'tx_signed' || entry.actor || entry.detail) {
    fields.push(eventType, entry.actor ?? '', entry.detail ?? '');
  }

  return createHash('sha256').update(fields.join('|')).digest('hex');
}

export function appendAuditEntry(entry: AuditEntry): AuditRow {
  return sqlite.appendAuditEntry(entry);
}

/**
 * Append a decision entry (#1022) to the same hash chain as signed
 * transactions. A failure is logged rather than thrown: the decision itself
 * (a pause, an approval) must still take effect.
 */
export function recordAuditDecision(
  eventType: Exclude<AuditEventType, 'tx_signed'>,
  actor: string,
  entry: Omit<AuditEntry, 'ts' | 'eventType' | 'actor'>
): void {
  try {
    appendAuditEntry({ ...entry, ts: new Date().toISOString(), eventType, actor });
  } catch (err) {
    auditLog.error(
      { eventType, actor, error: err instanceof Error ? err.message : String(err) },
      'Failed to append audit decision entry'
    );
  }
}

export function getAuditLog(db?: Database.Database): AuditRow[] {
  return sqlite.getAuditLog(db);
}

/**
 * Recompute the hash chain from the genesis hash forward (`npm run
 * audit:verify`). Covers every entry type. Stops at the first row that was
 * modified, removed or reordered.
 *
 * @param db - Database to verify; the agent's own database when omitted.
 */
export function verifyAuditChain(db?: Database.Database): AuditVerification {
  const rows = getAuditLog(db);
  let expectedPrevHash = AUDIT_GENESIS_HASH;

  for (const [index, row] of rows.entries()) {
    if (row.prevHash !== expectedPrevHash) {
      return {
        ok: false,
        checked: index,
        brokenAt: row.id,
        reason: `prevHash does not match the previous row: a row was removed or reordered`,
      };
    }

    if (row.hash !== computeAuditHash(row.prevHash, row)) {
      return {
        ok: false,
        checked: index,
        brokenAt: row.id,
        reason: `hash does not match the row contents: the row was modified`,
      };
    }

    expectedPrevHash = row.hash;
  }

  return { ok: true, checked: rows.length };
}

// ─── Cumulative spending window (#244) ────────────────────────────────────────

export interface SpendingRecord {
  amount: number;
  timestamp: number;
}

export function saveSpendingRecord(record: SpendingRecord): void {
  sqlite.saveSpendingRecord(record);
}

export function loadSpendingRecords(sinceMs: number): SpendingRecord[] {
  return sqlite.loadSpendingRecords(sinceMs);
}

export function pruneSpendingRecords(cutoffMs: number): void {
  sqlite.pruneSpendingRecords(cutoffMs);
}

export function clearSpendingRecords(): void {
  sqlite.clearSpendingRecords();
}

export interface SpendingReservation {
  id: number;
  total: number;
  totalStroops?: bigint;
}

export function reserveSpendingRecord(
  amount: number,
  limit: number,
  sinceMs: number,
  now: number = Date.now()
): SpendingReservation {
  return sqlite.reserveSpendingRecord(amount, limit, sinceMs, now);
}

export function deleteSpendingRecord(id: number): void {
  sqlite.deleteSpendingRecord(id);
}

export interface TrackedSpendingRecord {
  id: string;
  assetKey: string | null;
  stroops: bigint;
  timestamp: number;
  category?: string | null;
  agentId?: string | null;
}

export function saveTrackedSpendingRecord(
  record: TrackedSpendingRecord & { assetKey: string }
): void {
  sqlite.saveTrackedSpendingRecord(record);
}

export function getSpendingRecordsSince(sinceMs: number): TrackedSpendingRecord[] {
  return sqlite.getSpendingRecordsSince(sinceMs);
}

export function deleteTrackedSpendingRecord(reservationId: string): void {
  sqlite.deleteTrackedSpendingRecord(reservationId);
}

// ─── Key-value agent state ───────────────────────────────────────────────────

export function saveAgentState(key: string, value: string): void {
  sqlite.saveAgentState(key, value);
}

export function loadAgentState(key: string): string | undefined {
  return sqlite.loadAgentState(key);
}

/**
 * Every agent-state entry whose key starts with `prefix`. Used by the MPP
 * session sweeper to find channels without knowing their ids up front.
 */
export function listAgentStateByPrefix(prefix: string): Array<{ key: string; value: string }> {
  return sqlite.listAgentStateByPrefix(prefix);
}

// ─── Pending approvals (#736) ─────────────────────────────────────────────────

export type ApprovalStatus = 'pending_approval' | 'approved' | 'denied' | 'expired';

export interface PendingApproval {
  id: string;
  taskType: string;
  payload: unknown;
  amount: string;
  correlationId: string | null;
  status: ApprovalStatus;
  createdAt: number;
  expiresAt: number;
  decidedAt: number | null;
  /** Name of the approver who made the final decision (#954), or "admin" when
   * decided with the shared ADMIN_API_TOKEN. Null until decided. */
  decidedBy: string | null;
}

export interface ApprovalAuditRow {
  approvalId: string;
  decision: Exclude<ApprovalStatus, 'pending_approval'>;
  ts: number;
}

export function savePendingApproval(
  approval: Omit<PendingApproval, 'status' | 'decidedAt' | 'decidedBy'>
): void {
  sqlite.savePendingApproval(approval);
}

export function getPendingApproval(id: string): PendingApproval | undefined {
  return sqlite.getPendingApproval(id);
}

export function listPendingApprovals(): PendingApproval[] {
  return sqlite.listPendingApprovals();
}

export function decideApproval(
  id: string,
  decision: 'approved' | 'denied',
  now: number = Date.now(),
  decidedBy: string | null = null
): boolean {
  return sqlite.decideApproval(id, decision, now, decidedBy);
}

/**
 * Record a distinct approver's "approve" vote for a held task (#954).
 * @returns the number of distinct approvers who have voted so far.
 */
export function recordApprovalVote(id: string, approver: string, now: number = Date.now()): number {
  return sqlite.recordApprovalVote(id, approver, now);
}

/** Names of every approver who has voted "approve" on a held task so far. */
export function getApprovalVotes(id: string): string[] {
  return sqlite.getApprovalVotes(id);
}

/** Drop approvals decided or expired before `beforeMs` (#963). */
export function pruneDecidedApprovals(beforeMs: number): number {
  return sqlite.pruneDecidedApprovals(beforeMs);
}

export function expirePendingApprovals(now: number = Date.now()): string[] {
  return sqlite.expirePendingApprovals(now);
}

export function getApprovalAuditLog(): ApprovalAuditRow[] {
  return sqlite.getApprovalAuditLog();
}

// ─── Payment idempotency keys ─────────────────────────────────────────────────

/**
 * How long an in_progress claim holds a key. If the worker crashes mid-flight
 * the claim expires after this window and the key can be claimed again, so a
 * crash can never permanently brick a key (#951).
 */
export const IDEMPOTENCY_IN_PROGRESS_TTL_MS = 5 * 60 * 1000;

export type IdempotencyClaim =
  | { status: 'claimed' }
  | { status: 'in_progress' }
  | { status: 'conflict' }
  | { status: 'cached'; result: AgentResult };

/** Atomically claim an idempotency key before executing (#951). */
export function claimIdempotencyKey(
  key: string,
  taskType: string,
  payload: unknown,
  inProgressTtlMs: number = IDEMPOTENCY_IN_PROGRESS_TTL_MS
): IdempotencyClaim {
  return sqlite.claimIdempotencyKey(key, taskType, payload, inProgressTtlMs);
}

/** Release an in_progress claim without caching a result (#950). */
export function releaseIdempotencyKey(key: string): void {
  sqlite.releaseIdempotencyKey(key);
}

export function getIdempotencyResult(
  key: string,
  payload: unknown
): AgentResult | { conflict: true } | null {
  return sqlite.getIdempotencyResult(key, payload);
}

export function saveIdempotencyResult(
  key: string,
  taskType: string,
  payload: unknown,
  result: AgentResult
): void {
  sqlite.saveIdempotencyResult(key, taskType, payload, result);
}

export function pruneIdempotencyKeys(): number {
  return sqlite.pruneIdempotencyKeys();
}

// ─── X402 rate limiter records ───────────────────────────────────────────────

export function saveX402RateRecord(timestamp: number): void {
  sqlite.saveX402RateRecord(timestamp);
}

export function loadX402RateRecords(sinceMs: number): number[] {
  return sqlite.loadX402RateRecords(sinceMs);
}

export function pruneX402RateRecords(cutoffMs: number): void {
  sqlite.pruneX402RateRecords(cutoffMs);
}

export function clearX402RateRecords(): void {
  sqlite.clearX402RateRecords();
}

// ─── Signed payment receipts (#1147) ─────────────────────────────────────────

export function saveReceipt(signed: SignedPaymentReceipt): void {
  sqlite.saveReceipt(signed);
}

export function getReceipt(id: string): SignedPaymentReceipt | undefined {
  return sqlite.getReceipt(id);
}

export function getReceiptByTxHash(txHash: string): SignedPaymentReceipt | undefined {
  return sqlite.getReceiptByTxHash(txHash);
}

export function listReceipts(limit = 50, offset = 0): SignedPaymentReceipt[] {
  return sqlite.listReceipts(limit, offset);
}

// ─── Accounting export (#1148) ───────────────────────────────────────────────

export interface SpendingExportFilter {
  from?: string;
  to?: string;
  category?: string;
  agentId?: string;
}

export interface SpendingExportRow {
  date: string;
  asset: string;
  amount: string;
  fiatValue: string;
  destination: string;
  memo: string;
  taskType: string;
  category: string;
  txHash: string;
  approvalId: string;
}

export function getSpendingExportRows(
  filter: SpendingExportFilter = {},
  db?: Database.Database
): SpendingExportRow[] {
  return sqlite.getSpendingExportRows(filter, db);
}

const SPENDING_CSV_HEADERS = [
  'date',
  'asset',
  'amount',
  'fiat_value',
  'destination',
  'memo',
  'task_type',
  'category',
  'tx_hash',
  'approval_id',
] as const;

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Format spending export rows as an RFC 4180 CSV (QuickBooks/Xero friendly). */
export function formatSpendingCsv(rows: SpendingExportRow[]): string {
  const lines: string[] = [SPENDING_CSV_HEADERS.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.date,
        row.asset,
        row.amount,
        row.fiatValue,
        row.destination,
        row.memo,
        row.taskType,
        row.category,
        row.txHash,
        row.approvalId,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

// ─── Test hook ────────────────────────────────────────────────────────────────

export function _setDb(db: Database.Database | null): void {
  sqlite._setDb(db);
}

// ─── Plan persistence (issue #908) ───────────────────────────────────────────

export type PlanStatus = 'pending' | 'confirmed' | 'cancelled' | 'expired' | 'executed';

export type PlanAuditEvent =
  | 'created'
  | 'confirmed'
  | 'cancelled'
  | 'expired'
  | 'executed'
  | 'execute_failed';

export interface PersistedPlan {
  id: string;
  /** SHA-256 hex of JSON.stringify(tasks). */
  hash: string;
  /** Raw JSON string of the tasks array. */
  tasks: string;
  /** Human-readable summary. */
  preview: string;
  status: PlanStatus;
  createdAt: string;
  expiresAt: string;
}

export interface PlanAuditRow {
  id: number;
  planId: string;
  event: PlanAuditEvent;
  ts: string;
  detail: string | null;
}

/** Compute the canonical hash for a tasks array. */
export function computePlanHash(tasks: unknown): string {
  return createHash('sha256').update(JSON.stringify(tasks)).digest('hex');
}

/** Persist a newly created plan in `pending` status and write a `created` audit row. */
export function savePlan(plan: Omit<PersistedPlan, 'status'>): PersistedPlan {
  const db = sqlite.getDb();
  const persist = db.transaction((): PersistedPlan => {
    db.prepare(
      `INSERT INTO plans (id, hash, tasks, preview, status, createdAt, expiresAt)
       VALUES (@id, @hash, @tasks, @preview, 'pending', @createdAt, @expiresAt)`
    ).run(plan);
    db.prepare(
      `INSERT INTO plan_audit_log (planId, event, ts, detail) VALUES (?, 'created', ?, NULL)`
    ).run(plan.id, new Date().toISOString());
    return { ...plan, status: 'pending' };
  });
  return persist();
}

/** Load a single plan by id. Returns undefined when not found. */
export function getPlan(id: string): PersistedPlan | undefined {
  return sqlite.getDb()
    .prepare(`SELECT id, hash, tasks, preview, status, createdAt, expiresAt FROM plans WHERE id = ?`)
    .get(id) as PersistedPlan | undefined;
}

/**
 * Atomically confirm a pending, unexpired plan.
 *
 * Uses a conditional UPDATE so two concurrent confirm calls can never both
 * succeed.  The plan moves to `confirmed`; callers should then immediately
 * execute it and call `markPlanExecuted` or `markPlanExecuteFailed`.
 *
 * @returns true when this call made the transition, false otherwise.
 */
export function confirmPlan(id: string, now: string = new Date().toISOString()): boolean {
  const db = sqlite.getDb();
  const confirm = db.transaction((): boolean => {
    const info = db
      .prepare(
        `UPDATE plans SET status = 'confirmed'
         WHERE id = ? AND status = 'pending' AND expiresAt > ?`
      )
      .run(id, now);
    if (info.changes !== 1) return false;
    db.prepare(
      `INSERT INTO plan_audit_log (planId, event, ts, detail) VALUES (?, 'confirmed', ?, NULL)`
    ).run(id, now);
    return true;
  });
  return confirm();
}

/**
 * Atomically cancel a pending plan.
 *
 * @returns true when this call made the transition, false otherwise.
 */
export function cancelPlan(id: string, now: string = new Date().toISOString()): boolean {
  const db = sqlite.getDb();
  const cancel = db.transaction((): boolean => {
    const info = db
      .prepare(`UPDATE plans SET status = 'cancelled' WHERE id = ? AND status = 'pending'`)
      .run(id);
    if (info.changes !== 1) return false;
    db.prepare(
      `INSERT INTO plan_audit_log (planId, event, ts, detail) VALUES (?, 'cancelled', ?, NULL)`
    ).run(id, now);
    return true;
  });
  return cancel();
}

/**
 * Mark a confirmed plan as executed.
 * @param detail - Optional JSON-serialisable detail (e.g. tx hashes).
 */
export function markPlanExecuted(id: string, detail?: unknown): void {
  const db = sqlite.getDb();
  const ts = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE plans SET status = 'executed' WHERE id = ? AND status = 'confirmed'`).run(id);
    db.prepare(
      `INSERT INTO plan_audit_log (planId, event, ts, detail) VALUES (?, 'executed', ?, ?)`
    ).run(id, ts, detail !== undefined ? JSON.stringify(detail) : null);
  })();
}

/** Mark a confirmed plan as failed to execute. */
export function markPlanExecuteFailed(id: string, error: string): void {
  const db = sqlite.getDb();
  const ts = new Date().toISOString();
  db.transaction(() => {
    // Revert to pending so the operator can retry.
    db.prepare(`UPDATE plans SET status = 'pending' WHERE id = ? AND status = 'confirmed'`).run(id);
    db.prepare(
      `INSERT INTO plan_audit_log (planId, event, ts, detail) VALUES (?, 'execute_failed', ?, ?)`
    ).run(id, ts, JSON.stringify({ error }));
  })();
}

/**
 * Mark every pending plan past its deadline as `expired`.
 * @returns ids that were expired in this call.
 */
export function expireOldPlans(now: string = new Date().toISOString()): string[] {
  const db = sqlite.getDb();
  const expire = db.transaction((): string[] => {
    const rows = db
      .prepare(`SELECT id FROM plans WHERE status = 'pending' AND expiresAt <= ?`)
      .all(now) as Array<{ id: string }>;
    const update = db.prepare(`UPDATE plans SET status = 'expired' WHERE id = ?`);
    const audit = db.prepare(
      `INSERT INTO plan_audit_log (planId, event, ts, detail) VALUES (?, 'expired', ?, NULL)`
    );
    for (const { id } of rows) {
      update.run(id);
      audit.run(id, now);
    }
    return rows.map((r) => r.id);
  });
  return expire();
}

/** Full audit trail for a plan, oldest first. */
export function getPlanAuditLog(planId: string): PlanAuditRow[] {
  return sqlite.getDb()
    .prepare(
      `SELECT id, planId, event, ts, detail FROM plan_audit_log WHERE planId = ? ORDER BY id ASC`
    )
    .all(planId) as PlanAuditRow[];
}

// ─── x402 seller payments & refunds (#1152, #1153) ────────────────────────────

export type X402PaymentStatus = 'settled' | 'failed';

export interface X402PaymentRecord {
  id: string;
  route: string;
  method: string;
  payer: string;
  payTo: string;
  amount: string;
  amountStroops: string;
  assetCode: string;
  assetIssuer?: string;
  network: string;
  txHash?: string;
  status: X402PaymentStatus;
  error?: string;
  createdAt: string;
}

export interface X402RefundRecord {
  id: string;
  paymentId: string;
  payer: string;
  amount: string;
  amountStroops: string;
  assetCode: string;
  assetIssuer?: string;
  txHash: string;
  ledger?: number;
  reason?: string;
  createdAt: string;
}

function ensureX402SellerTables(): Database.Database {
  const db = sqlite.getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS x402_payments (
      id TEXT PRIMARY KEY,
      route TEXT NOT NULL,
      method TEXT NOT NULL,
      payer TEXT NOT NULL,
      payTo TEXT NOT NULL,
      amount TEXT NOT NULL,
      amountStroops TEXT NOT NULL,
      assetCode TEXT NOT NULL,
      assetIssuer TEXT,
      network TEXT NOT NULL,
      txHash TEXT,
      status TEXT NOT NULL,
      error TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_x402_payments_created
      ON x402_payments (createdAt);
    CREATE INDEX IF NOT EXISTS idx_x402_payments_route
      ON x402_payments (route);
    CREATE INDEX IF NOT EXISTS idx_x402_payments_payer
      ON x402_payments (payer);

    CREATE TABLE IF NOT EXISTS x402_refunds (
      id TEXT PRIMARY KEY,
      paymentId TEXT NOT NULL,
      payer TEXT NOT NULL,
      amount TEXT NOT NULL,
      amountStroops TEXT NOT NULL,
      assetCode TEXT NOT NULL,
      assetIssuer TEXT,
      txHash TEXT NOT NULL,
      ledger INTEGER,
      reason TEXT,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (paymentId) REFERENCES x402_payments(id)
    );

    CREATE INDEX IF NOT EXISTS idx_x402_refunds_payment
      ON x402_refunds (paymentId);
    CREATE INDEX IF NOT EXISTS idx_x402_refunds_created
      ON x402_refunds (createdAt);
  `);
  return db;
}

export function saveX402Payment(record: X402PaymentRecord): void {
  const db = ensureX402SellerTables();
  db.prepare(
    `INSERT INTO x402_payments
      (id, route, method, payer, payTo, amount, amountStroops, assetCode, assetIssuer, network, txHash, status, error, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    record.id,
    record.route,
    record.method.toUpperCase(),
    record.payer,
    record.payTo,
    record.amount,
    record.amountStroops,
    record.assetCode,
    record.assetIssuer ?? null,
    record.network,
    record.txHash ?? null,
    record.status,
    record.error ?? null,
    record.createdAt
  );
}

export function getX402Payment(id: string): X402PaymentRecord | undefined {
  const db = ensureX402SellerTables();
  const row = db
    .prepare(
      `SELECT id, route, method, payer, payTo, amount, amountStroops, assetCode, assetIssuer, network, txHash, status, error, createdAt
       FROM x402_payments WHERE id = ?`
    )
    .get(id) as
    | (Omit<X402PaymentRecord, 'assetIssuer' | 'txHash' | 'error'> & {
        assetIssuer: string | null;
        txHash: string | null;
        error: string | null;
      })
    | undefined;

  if (!row) return undefined;
  return {
    id: row.id,
    route: row.route,
    method: row.method,
    payer: row.payer,
    payTo: row.payTo,
    amount: row.amount,
    amountStroops: row.amountStroops,
    assetCode: row.assetCode,
    ...(row.assetIssuer ? { assetIssuer: row.assetIssuer } : {}),
    network: row.network,
    ...(row.txHash ? { txHash: row.txHash } : {}),
    status: row.status,
    ...(row.error ? { error: row.error } : {}),
    createdAt: row.createdAt,
  };
}

export interface ListX402PaymentsFilter {
  since?: string;
  until?: string;
  route?: string;
  payer?: string;
  status?: X402PaymentStatus;
}

export function listX402Payments(filter: ListX402PaymentsFilter = {}): X402PaymentRecord[] {
  const db = ensureX402SellerTables();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter.since) {
    conditions.push('createdAt >= ?');
    params.push(filter.since);
  }
  if (filter.until) {
    conditions.push('createdAt <= ?');
    params.push(filter.until);
  }
  if (filter.route) {
    conditions.push('route = ?');
    params.push(filter.route);
  }
  if (filter.payer) {
    conditions.push('payer = ?');
    params.push(filter.payer);
  }
  if (filter.status) {
    conditions.push('status = ?');
    params.push(filter.status);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT id, route, method, payer, payTo, amount, amountStroops, assetCode, assetIssuer, network, txHash, status, error, createdAt
       FROM x402_payments ${where}
       ORDER BY createdAt DESC`
    )
    .all(...params) as Array<
    Omit<X402PaymentRecord, 'assetIssuer' | 'txHash' | 'error'> & {
      assetIssuer: string | null;
      txHash: string | null;
      error: string | null;
    }
  >;

  return rows.map((row) => ({
    id: row.id,
    route: row.route,
    method: row.method,
    payer: row.payer,
    payTo: row.payTo,
    amount: row.amount,
    amountStroops: row.amountStroops,
    assetCode: row.assetCode,
    ...(row.assetIssuer ? { assetIssuer: row.assetIssuer } : {}),
    network: row.network,
    ...(row.txHash ? { txHash: row.txHash } : {}),
    status: row.status,
    ...(row.error ? { error: row.error } : {}),
    createdAt: row.createdAt,
  }));
}

export function saveX402Refund(record: X402RefundRecord): void {
  const db = ensureX402SellerTables();
  db.prepare(
    `INSERT INTO x402_refunds
      (id, paymentId, payer, amount, amountStroops, assetCode, assetIssuer, txHash, ledger, reason, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    record.id,
    record.paymentId,
    record.payer,
    record.amount,
    record.amountStroops,
    record.assetCode,
    record.assetIssuer ?? null,
    record.txHash,
    record.ledger ?? null,
    record.reason ?? null,
    record.createdAt
  );
}

export function getX402RefundsForPayment(paymentId: string): X402RefundRecord[] {
  return listX402Refunds({ paymentId });
}

export interface ListX402RefundsFilter {
  since?: string;
  until?: string;
  paymentId?: string;
}

export function listX402Refunds(filter: ListX402RefundsFilter = {}): X402RefundRecord[] {
  const db = ensureX402SellerTables();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter.since) {
    conditions.push('createdAt >= ?');
    params.push(filter.since);
  }
  if (filter.until) {
    conditions.push('createdAt <= ?');
    params.push(filter.until);
  }
  if (filter.paymentId) {
    conditions.push('paymentId = ?');
    params.push(filter.paymentId);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT id, paymentId, payer, amount, amountStroops, assetCode, assetIssuer, txHash, ledger, reason, createdAt
       FROM x402_refunds ${where}
       ORDER BY createdAt DESC`
    )
    .all(...params) as Array<
    Omit<X402RefundRecord, 'assetIssuer' | 'ledger' | 'reason'> & {
      assetIssuer: string | null;
      ledger: number | null;
      reason: string | null;
    }
  >;

  return rows.map((row) => ({
    id: row.id,
    paymentId: row.paymentId,
    payer: row.payer,
    amount: row.amount,
    amountStroops: row.amountStroops,
    assetCode: row.assetCode,
    ...(row.assetIssuer ? { assetIssuer: row.assetIssuer } : {}),
    txHash: row.txHash,
    ...(row.ledger !== null ? { ledger: row.ledger } : {}),
    ...(row.reason ? { reason: row.reason } : {}),
    createdAt: row.createdAt,
  }));
}

export function getTotalRefundedStroops(paymentId: string): bigint {
  const refunds = getX402RefundsForPayment(paymentId);
  return refunds.reduce((sum, r) => sum + BigInt(r.amountStroops), 0n);
}
