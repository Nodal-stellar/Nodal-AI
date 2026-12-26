/**
 * tests/audit_decisions.test.ts
 *
 * Structured decision entries in the hash-chained audit log (#1022): approvals,
 * kill-switch changes, trigger fires and plan confirmations are recorded in the
 * same chain as signed transactions, and `verifyAuditChain` (npm run
 * audit:verify) checks all of them.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { migrateSqlite } from '../backend/db/migrate';
import {
  _setDb,
  appendAuditEntry,
  computeAuditHash,
  getAuditLog,
  recordAuditDecision,
  verifyAuditChain,
  AUDIT_GENESIS_HASH,
  type AuditEntry,
} from '../backend/persistence';
import { _resetKillSwitch, pauseAgent, resumeAgent } from '../backend/kill_switch';
import { createPlan, executePlan } from '../backend/executor';
import { TriggerManager, type Trigger } from '../backend/triggers';
import { getStorage } from '../backend/db/storage';

vi.mock('../backend/config', () => ({
  config: {
    PAUSED: false,
    KILL_SWITCH_SYNC_INTERVAL_MS: 2_000,
    STELLAR_NETWORK: 'testnet',
    HORIZON_URL: 'https://horizon-testnet.stellar.org',
    SOROBAN_RPC_URL: 'https://soroban-testnet.stellar.org',
  },
}));

vi.mock('../backend/webhook', () => ({
  dispatchWebhook: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../backend/agent', () => ({
  VALUE_MOVING_TASK_TYPES: new Set(['stellar_payment']),
  PayFiAgent: class {},
}));

const DEST = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

const TX_ENTRY: AuditEntry = {
  ts: '2026-12-17T12:00:00.000Z',
  correlationId: 'corr-1',
  taskType: 'stellar_payment',
  txHash: 'a'.repeat(64),
  destination: DEST,
  asset: 'XLM',
  amount: '10',
};

let db: Database.Database;

beforeEach(() => {
  db = new Database(':memory:');
  migrateSqlite(db);
  _setDb(db);
  _resetKillSwitch();
});

afterEach(() => {
  _setDb(null);
});

const eventTypes = () => getAuditLog().map((row) => row.eventType);

describe('decision entries', () => {
  it('chains every decision type with signed transactions and verifies the mix', () => {
    appendAuditEntry(TX_ENTRY);
    recordAuditDecision('approval_decided', 'alice', {
      taskType: 'stellar_payment',
      amount: '500',
      detail: JSON.stringify({ approvalId: 'ap-1', decision: 'approved' }),
    });
    recordAuditDecision('agent_paused', 'admin', { taskType: 'kill_switch' });
    recordAuditDecision('agent_resumed', 'admin', { taskType: 'kill_switch' });
    recordAuditDecision('trigger_fired', 'trigger:t1', { taskType: 'stellar_payment' });
    recordAuditDecision('plan_confirmed', 'user', { taskType: 'plan' });
    appendAuditEntry({ ...TX_ENTRY, txHash: 'b'.repeat(64) });

    expect(eventTypes()).toEqual([
      'tx_signed',
      'approval_decided',
      'agent_paused',
      'agent_resumed',
      'trigger_fired',
      'plan_confirmed',
      'tx_signed',
    ]);
    const approval = getAuditLog()[1]!;
    expect(approval.actor).toBe('alice');
    expect(approval.txHash).toBeUndefined();
    expect(JSON.parse(approval.detail!)).toEqual({ approvalId: 'ap-1', decision: 'approved' });
    expect(verifyAuditChain()).toEqual({ ok: true, checked: 7 });
  });

  it('keeps the hash of a signed-transaction entry written before #1022', () => {
    expect(computeAuditHash(AUDIT_GENESIS_HASH, { ...TX_ENTRY, eventType: 'tx_signed' })).toBe(
      computeAuditHash(AUDIT_GENESIS_HASH, TX_ENTRY)
    );

    // A row inserted without the new columns gets eventType 'tx_signed' and
    // still verifies.
    db.prepare(
      `INSERT INTO audit_log (ts, correlationId, taskType, txHash, destination, asset, amount, prevHash, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      TX_ENTRY.ts,
      TX_ENTRY.correlationId,
      TX_ENTRY.taskType,
      TX_ENTRY.txHash,
      TX_ENTRY.destination,
      TX_ENTRY.asset,
      TX_ENTRY.amount,
      AUDIT_GENESIS_HASH,
      computeAuditHash(AUDIT_GENESIS_HASH, TX_ENTRY)
    );
    recordAuditDecision('agent_paused', 'admin', { taskType: 'kill_switch' });

    expect(verifyAuditChain()).toEqual({ ok: true, checked: 2 });
  });

  it('detects a changed actor, event type or detail', () => {
    recordAuditDecision('approval_decided', 'alice', {
      taskType: 'stellar_payment',
      detail: JSON.stringify({ approvalId: 'ap-1', decision: 'denied' }),
    });
    db.exec(`DROP TRIGGER audit_log_no_update`);

    for (const tamper of [
      `UPDATE audit_log SET actor = 'mallory' WHERE id = 1`,
      `UPDATE audit_log SET eventType = 'tx_signed', actor = NULL, detail = NULL WHERE id = 1`,
      `UPDATE audit_log SET detail = '{"approvalId":"ap-1","decision":"approved"}' WHERE id = 1`,
    ]) {
      const snapshot = db
        .prepare(`SELECT eventType, actor, detail FROM audit_log WHERE id = 1`)
        .get();
      db.prepare(tamper).run();

      const result = verifyAuditChain();
      expect(result.ok).toBe(false);
      expect(result.brokenAt).toBe(1);
      expect(result.reason).toMatch(/modified/);

      const { eventType, actor, detail } = snapshot as Record<string, string | null>;
      db.prepare(`UPDATE audit_log SET eventType = ?, actor = ?, detail = ? WHERE id = 1`).run(
        eventType,
        actor,
        detail
      );
    }
  });
});

describe('decision sources', () => {
  it('records pause and resume with the actor and reason', () => {
    pauseAgent('incident 42', 'alice');
    resumeAgent();

    const [paused, resumed] = getAuditLog();
    expect(paused).toMatchObject({
      eventType: 'agent_paused',
      actor: 'alice',
      taskType: 'kill_switch',
    });
    expect(JSON.parse(paused!.detail!)).toEqual({ reason: 'incident 42' });
    expect(resumed).toMatchObject({ eventType: 'agent_resumed', actor: 'admin' });
    expect(verifyAuditChain().ok).toBe(true);
  });

  it('records plan_confirmed when a plan that moves funds is confirmed', async () => {
    const agent = { runSequence: vi.fn().mockResolvedValue([]) } as any;
    const plan = createPlan([
      { type: 'stellar_payment', payload: { destination: DEST, amount: '1' } },
    ]);

    await executePlan(agent, plan, { confirm: async () => true });

    const [entry] = getAuditLog();
    expect(entry).toMatchObject({ eventType: 'plan_confirmed', actor: 'user', taskType: 'plan' });
    expect(JSON.parse(entry!.detail!)).toMatchObject({
      planId: plan.id,
      tasks: ['stellar_payment'],
    });
  });

  it('records nothing for a read-only plan or a denied plan', async () => {
    const agent = { runSequence: vi.fn().mockResolvedValue([]) } as any;

    await executePlan(agent, createPlan([{ type: 'account_info', payload: {} }]));
    await executePlan(
      agent,
      createPlan([{ type: 'stellar_payment', payload: { destination: DEST, amount: '1' } }]),
      { confirm: async () => false }
    );

    expect(getAuditLog()).toEqual([]);
  });

  it('records trigger_fired before a trigger runs its task', async () => {
    // Dedupe and trigger persistence are covered elsewhere; this test is about
    // the audit entry written between them.
    vi.spyOn(getStorage(), 'recordTriggerFired').mockResolvedValue(true);
    vi.spyOn(getStorage(), 'saveTrigger').mockResolvedValue();
    const agent = { run: vi.fn().mockResolvedValue({ success: true }) } as any;
    const manager = new TriggerManager(agent);
    const trigger: Trigger = {
      id: 'trig_1',
      source: 'storage_change',
      filter: { contractId: 'C1' },
      task: { type: 'soroban_invoke', payload: { contractId: 'C1', method: 'release' } },
      enabled: true,
      createdAt: '2026-12-17T12:00:00.000Z',
    };
    (manager as any).triggers.set(trigger.id, trigger);

    await (manager as any).handleStorageChange('C1', { keyXdr: 'key', ledger: 7 });

    expect(agent.run).toHaveBeenCalledWith(trigger.task);
    const [entry] = getAuditLog();
    expect(entry).toMatchObject({
      eventType: 'trigger_fired',
      actor: 'trigger:trig_1',
      taskType: 'soroban_invoke',
    });
    expect(JSON.parse(entry!.detail!)).toEqual({
      triggerId: 'trig_1',
      source: 'storage_change',
      eventId: '7:key',
    });
  });
});
