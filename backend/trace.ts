/**
 * backend/trace.ts
 *
 * Run traces: for each correlation id, a timeline of what happened to a
 * request: queued, started, held for approval, retried, submitted, confirmed,
 * completed or failed. Every run source (a plan, an MCP call, a trigger, the
 * HTTP API) goes through the agent and shares a correlation id, so one recorder
 * on the agent's events covers all of them.
 *
 * Only metadata is kept: event name, task type, outcome, error text, approval
 * id and transaction hash. Task payloads and results are NOT stored, so a trace
 * cannot leak a recipient, memo or secret. Traces live in memory, newest 500
 * runs and 200 entries each; they are gone after a restart.
 */

import type { EventEmitter } from 'events';

export interface TraceEntry {
  at: string;
  event: string;
  taskType?: string;
  success?: boolean;
  error?: string;
  approvalId?: string;
  txHash?: string;
  ledger?: number;
  attempt?: number;
}

const MAX_TRACES = 500;
const MAX_ENTRIES = 200;
const EVENTS = [
  'task:queued',
  'task:started',
  'task:held',
  'task:retry',
  'tx:submitted',
  'tx:confirmed',
  'task:complete',
  'task:failed',
] as const;

const traces = new Map<string, TraceEntry[]>();
const approvalToCorrelation = new Map<string, string>();

export function recordTraceEvent(event: string, payload: Record<string, unknown>): void {
  const id = payload['correlationId'];
  if (typeof id !== 'string' || !id) return;

  let list = traces.get(id);
  if (!list) {
    if (traces.size >= MAX_TRACES) {
      const oldest = traces.keys().next().value;
      if (oldest !== undefined) traces.delete(oldest);
    }
    list = [];
    traces.set(id, list);
  }
  if (list.length >= MAX_ENTRIES) return;

  const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
  const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
  const data = (payload['data'] ?? {}) as Record<string, unknown>;
  const entry: TraceEntry = { at: new Date().toISOString(), event };
  const taskType = str(payload['taskType']);
  if (taskType) entry.taskType = taskType;
  if (typeof payload['success'] === 'boolean') entry.success = payload['success'];
  const error = str(payload['error']);
  if (error) entry.error = error.slice(0, 500);
  const approvalId = str(payload['approvalId']);
  if (approvalId) {
    entry.approvalId = approvalId;
    approvalToCorrelation.set(approvalId, id);
  }
  const txHash = str(payload['hash']) ?? str(data['txHash']);
  if (txHash) entry.txHash = txHash;
  const ledger = num(payload['ledger']) ?? num(data['ledger']);
  if (ledger !== undefined) entry.ledger = ledger;
  const attempt = num(payload['attempt']);
  if (attempt !== undefined) entry.attempt = attempt;
  list.push(entry);
}

export function attachTraceRecorder(agent: EventEmitter): void {
  for (const name of EVENTS) {
    agent.on(name, (payload: unknown) => {
      if (payload && typeof payload === 'object') recordTraceEvent(name, payload as Record<string, unknown>);
    });
  }
}

/** The trace for a correlation id, or for an approval id that belongs to one. */
export function getTrace(id: string): { correlationId: string; entries: TraceEntry[] } | null {
  const correlationId = traces.has(id) ? id : approvalToCorrelation.get(id);
  if (!correlationId) return null;
  const entries = traces.get(correlationId);
  return entries ? { correlationId, entries } : null;
}

/** Most recent runs first. */
export function listTraces(limit = 20): Array<{ correlationId: string; taskType?: string; events: number; last: string }> {
  return [...traces.entries()]
    .slice(-limit)
    .reverse()
    .map(([correlationId, entries]) => ({
      correlationId,
      ...(entries[0]?.taskType ? { taskType: entries[0].taskType } : {}),
      events: entries.length,
      last: entries[entries.length - 1]?.event ?? '',
    }));
}
