/**
 * backend/treasury.ts
 *
 * Multi-agent treasury (#1154): one funded account (the agent account or its
 * AGENT_POLICY_ACCOUNT), many logical agents — support, research,
 * purchasing — each with its own spending envelope, audit trail and kill
 * switch.
 *
 * Envelopes come from AGENT_ENVELOPES, e.g. `support:50:1d,research:200:7d`.
 * When envelopes are configured, a value-moving task that names an
 * `agentId` is charged to that agent's envelope; an unknown agent id is
 * rejected. Pausing one agent halts only that agent's value-moving tasks —
 * the global kill switch (backend/kill_switch.ts) still halts everything.
 */

import { config } from './config';
import { normalizeScope, parseScopedLimits, ScopedBudgetTracker, type ScopedLimit, type ScopedUsage } from './budgets';
import { loadAgentState, saveAgentState } from './persistence';
import { createLogger } from './utils/logger';

const log = createLogger('treasury');

const PAUSED_KEY_PREFIX = 'treasury_paused:';

// ─── Envelopes ───────────────────────────────────────────────────────────────

let _envelopesRaw: string | undefined;
let _envelopesWindow: number | undefined;
let _envelopes = new Map<string, ScopedLimit>();

/** Agent id → envelope, parsed from AGENT_ENVELOPES. */
export function agentEnvelopes(): Map<string, ScopedLimit> {
  const raw = config.AGENT_ENVELOPES;
  if (raw !== _envelopesRaw || config.SPENDING_WINDOW_MS !== _envelopesWindow) {
    _envelopes = parseScopedLimits(raw, config.SPENDING_WINDOW_MS);
    _envelopesRaw = raw;
    _envelopesWindow = config.SPENDING_WINDOW_MS;
  }
  return _envelopes;
}

/** True when treasury mode is on (at least one envelope is configured). */
export function treasuryEnabled(): boolean {
  return agentEnvelopes().size > 0;
}

/**
 * Per-agent envelope tracker. Unknown agents are denied: in treasury mode an
 * agent without an envelope must not draw on the shared account.
 */
export const treasuryBudget = new ScopedBudgetTracker(() => agentEnvelopes(), 'agent', true);

// ─── Agent identity on tasks ─────────────────────────────────────────────────

interface IdentifiableTask {
  payload: unknown;
  agentId?: string | undefined;
}

/** The treasury agent a task runs as, or undefined for the default (un-enveloped) agent. */
export function resolveTaskAgentId(task: IdentifiableTask): string | undefined {
  if (typeof task.agentId === 'string' && task.agentId.trim()) return normalizeScope(task.agentId);
  const p = (task.payload ?? {}) as Record<string, unknown>;
  if (typeof p.agentId === 'string' && p.agentId.trim()) return normalizeScope(p.agentId);
  return undefined;
}

// ─── Per-agent kill switch ───────────────────────────────────────────────────

const pausedCache = new Map<string, boolean>();

/** True while `agentId`'s value-moving tasks are halted. */
export function isTreasuryAgentPaused(agentId: string): boolean {
  const id = normalizeScope(agentId);
  const cached = pausedCache.get(id);
  if (cached !== undefined) return cached;
  let paused = false;
  try {
    paused = loadAgentState(`${PAUSED_KEY_PREFIX}${id}`) === 'true';
  } catch {
    // No database — fall back to not paused.
  }
  pausedCache.set(id, paused);
  return paused;
}

function setTreasuryAgentPaused(agentId: string, paused: boolean, reason?: string): void {
  const id = normalizeScope(agentId);
  pausedCache.set(id, paused);
  try {
    saveAgentState(`${PAUSED_KEY_PREFIX}${id}`, String(paused));
  } catch (err) {
    // The in-memory state already applies to this process.
    log.warn({ agentId: id, error: String(err) }, 'Could not persist treasury agent pause state');
  }
  log.warn({ agentId: id, paused, reason }, paused ? 'Treasury agent paused' : 'Treasury agent resumed');
}

/** Halt one agent's value-moving tasks without affecting the others. */
export function pauseTreasuryAgent(agentId: string, reason?: string): void {
  setTreasuryAgentPaused(agentId, true, reason);
}

/** Resume one agent's value-moving tasks. */
export function resumeTreasuryAgent(agentId: string, reason?: string): void {
  setTreasuryAgentPaused(agentId, false, reason);
}

// ─── Dashboard view ──────────────────────────────────────────────────────────

export interface TreasuryAgentStatus extends ScopedUsage {
  agentId: string;
  paused: boolean;
}

/** Every configured agent with its envelope usage and pause state. */
export function listTreasuryAgents(now: number = Date.now()): TreasuryAgentStatus[] {
  return treasuryBudget.usage(now).map((usage) => ({
    ...usage,
    agentId: usage.scope,
    paused: isTreasuryAgentPaused(usage.scope),
  }));
}

/** FOR TESTING ONLY. @internal */
export function _resetTreasuryForTests(): void {
  pausedCache.clear();
  treasuryBudget._resetForTests();
}
