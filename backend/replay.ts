/**
 * backend/replay.ts
 *
 * Record-and-replay for failure reproduction.
 *
 * Record (opt-in): set NODAL_RECORD_DIR. Each task writes
 * `<dir>/<correlationId>.jsonl`: the task, then one line per RPC/Horizon call
 * made through `withRetry`, in order, with its result or error.
 *
 * Replay: `npm run replay -- <correlationId>` (scripts/replay.ts) sets
 * NODAL_REPLAY_FILE and runs the recorded task. Calls through `withRetry`
 * then return the recorded results in order instead of touching the network,
 * so the failure reproduces locally.
 *
 * Secrets are never written: keys that look secret are dropped, and any
 * Stellar secret key (S...) or Bearer token inside a string is replaced.
 * The task payload is sanitized the same way, so a replay of a task that
 * carried a secret will not have it. Recordings hold real account data
 * (addresses, balances); share them as you would logs.
 *
 * Limit: results are stored as JSON. A call whose result is a class instance
 * with methods (for example a loaded account) replays as a plain object.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { taskContext } from './events';

const SECRET_KEY_NAME = /secret|seed|mnemonic|private|password|passphrase|token|authorization|api[-_]?key/i;
const SECRET_VALUE = /S[A-Z2-7]{55}|Bearer\s+[A-Za-z0-9._~+/=-]+/g;
const REDACTED = '[redacted]';

/** Deep copy that drops secret-looking keys and masks secret-looking strings. */
export function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 20) return REDACTED;
  if (typeof value === 'string') return value.replace(SECRET_VALUE, REDACTED);
  if (typeof value === 'bigint') return `${value}n`;
  if (Array.isArray(value)) return value.map((v) => sanitize(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY_NAME.test(k) ? REDACTED : sanitize(v, depth + 1);
    }
    return out;
  }
  return value;
}

interface RpcEntry {
  kind: 'rpc';
  seq: number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

const counters = new Map<string, number>();

function recordDir(): string | undefined {
  return process.env['NODAL_RECORD_DIR'] || undefined;
}

function fileFor(dir: string, correlationId: string): string {
  // The id becomes a file name: keep it to safe characters.
  return join(dir, `${correlationId.replace(/[^A-Za-z0-9._-]/g, '_')}.jsonl`);
}

function append(correlationId: string, line: unknown): void {
  const dir = recordDir();
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  appendFileSync(fileFor(dir, correlationId), JSON.stringify(line) + '\n', { mode: 0o600 });
}

/** Save the task being run. Called once per task when recording is on. */
export function recordTask(correlationId: string, task: { type: string; payload?: unknown }): void {
  if (!recordDir()) return;
  counters.set(correlationId, 0);
  append(correlationId, { kind: 'task', type: task.type, payload: sanitize(task.payload) });
}

let replayEntries: RpcEntry[] | undefined;
let replayIndex = 0;

export function loadRecording(file: string): { type: string; payload: unknown } {
  if (!existsSync(file)) throw new Error(`No recording at ${file}`);
  const lines = readFileSync(file, 'utf-8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const task = lines.find((l) => l.kind === 'task');
  if (!task) throw new Error('The recording has no task line');
  replayEntries = lines.filter((l): l is RpcEntry => l.kind === 'rpc');
  replayIndex = 0;
  return { type: task.type, payload: task.payload };
}

/** Wraps one RPC attempt: replays it when replaying, records it when recording. */
export async function recordOrReplay<T>(fn: () => Promise<T>): Promise<T> {
  if (replayEntries) {
    const entry = replayEntries[replayIndex++];
    if (!entry) throw new Error('Replay ran out of recorded RPC calls');
    if (!entry.ok) throw new Error(entry.error ?? 'recorded failure');
    return entry.value as T;
  }

  const dir = recordDir();
  const correlationId = taskContext.getStore()?.correlationId;
  if (!dir || !correlationId) return fn();

  const seq = (counters.get(correlationId) ?? 0) + 1;
  counters.set(correlationId, seq);
  try {
    const value = await fn();
    append(correlationId, { kind: 'rpc', seq, ok: true, value: sanitize(value) } satisfies RpcEntry);
    return value;
  } catch (err) {
    const error = sanitize(err instanceof Error ? err.message : String(err)) as string;
    append(correlationId, { kind: 'rpc', seq, ok: false, error } satisfies RpcEntry);
    throw err;
  }
}

export function recordingPath(id: string, dir = process.env['NODAL_RECORD_DIR'] ?? 'recordings'): string {
  return fileFor(dir, id);
}
