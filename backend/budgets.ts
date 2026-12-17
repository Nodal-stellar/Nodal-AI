/**
 * backend/budgets.ts
 *
 * Rolling-window budgets keyed by an arbitrary scope (#1149, #1154).
 *
 * The asset-level {@link spending_tracker!SpendingTracker} answers "how much
 * USDC may the agent spend per day?". Real budgets are also set by purpose
 * ("data APIs: 20/day", category limits, #1149) and by agent identity
 * ("support agent: 50/day" envelopes against a shared treasury, #1154). Both
 * are the same shape — a limit and a window per scope — so they share this
 * tracker.
 *
 * Semantics mirror the asset tracker: reserve() checks before it mutates
 * (a rejected reservation leaves the window unchanged), commit() keeps the
 * hold, release() cancels it. Amounts are BigInt stroops.
 */

import { randomUUID } from 'crypto';
import { PolicyViolationError } from './errors';
import { stroopsToString, toStroops } from './utils/amount';

/** The limit that applies to one scope. */
export interface ScopedLimit {
  /** Maximum spend inside the window, in stroops. */
  limitStroops: bigint;
  /** Window length in milliseconds. */
  windowMs: number;
}

interface BudgetEntry {
  id: string;
  scope: string;
  stroops: bigint;
  timestampMs: number;
  committed: boolean;
}

/** Usage snapshot for one scope, as served to the dashboard. */
export interface ScopedUsage {
  scope: string;
  /** Committed + reserved spend in the window, 7-decimal string. */
  spent: string;
  /** Configured limit, 7-decimal string, or null when the scope is unlimited. */
  limit: string | null;
  windowMs: number | null;
  percentUsed: number | null;
}

const DURATION_RE = /^(\d+)(ms|s|m|h|d|w)?$/;
const DURATION_UNITS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
};

/** Parse "1d", "7d", "12h", "30m" or a bare millisecond count. */
export function parseDuration(value: string): number {
  const match = DURATION_RE.exec(value.trim());
  if (!match) throw new Error(`Invalid duration "${value}" (use e.g. 1d, 7d, 12h or ms)`);
  const ms = Number(match[1]) * DURATION_UNITS[match[2] ?? 'ms']!;
  if (!Number.isSafeInteger(ms) || ms <= 0) throw new Error(`Invalid duration "${value}"`);
  return ms;
}

/**
 * Parse a scoped-limit list: comma-separated `scope:limit[:window]`, e.g.
 * `data-apis:20:1d,contractors:500:7d`. Scope names are lower-cased. A
 * missing window falls back to `defaultWindowMs`.
 */
export function parseScopedLimits(
  raw: string | undefined,
  defaultWindowMs: number
): Map<string, ScopedLimit> {
  const limits = new Map<string, ScopedLimit>();
  if (!raw) return limits;
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const [scope, limit, window, ...extra] = trimmed.split(':');
    if (!scope || !limit || extra.length > 0) {
      throw new Error(`Invalid limit entry "${trimmed}" (expected scope:limit[:window])`);
    }
    limits.set(normalizeScope(scope), {
      limitStroops: toStroops(limit),
      windowMs: window ? parseDuration(window) : defaultWindowMs,
    });
  }
  return limits;
}

/** Canonical scope name: trimmed and lower-cased. */
export function normalizeScope(scope: string): string {
  return scope.trim().toLowerCase();
}

export class ScopedBudgetTracker {
  private entries: BudgetEntry[] = [];

  /**
   * @param limits - scope → limit. A function is re-read on every call so a
   *   config-backed tracker picks up the current limits.
   * @param label  - used in error messages ("category", "agent").
   * @param denyUnknown - when true, a scope with no configured limit is
   *   rejected instead of being unlimited.
   */
  constructor(
    private readonly limits: Map<string, ScopedLimit> | (() => Map<string, ScopedLimit>),
    private readonly label: string,
    private readonly denyUnknown = false
  ) {}

  private currentLimits(): Map<string, ScopedLimit> {
    return typeof this.limits === 'function' ? this.limits() : this.limits;
  }

  /** The limit configured for `scope`, if any. */
  limitFor(scope: string): ScopedLimit | undefined {
    return this.currentLimits().get(normalizeScope(scope));
  }

  /**
   * Hold `stroops` against `scope`'s limit.
   *
   * @returns a reservation id, or null when the scope has no limit (and
   *   unknown scopes are allowed) — nothing to track.
   * @throws PolicyViolationError when the hold would exceed the limit, or the
   *   scope is unknown and unknown scopes are denied.
   */
  reserve(scope: string, stroops: bigint, now: number = Date.now()): string | null {
    const key = normalizeScope(scope);
    const limit = this.limitFor(key);
    if (!limit) {
      if (this.denyUnknown) {
        throw new PolicyViolationError(`No ${this.label} budget is configured for "${key}"`);
      }
      return null;
    }

    const prospective = this.spentStroops(key, now) + stroops;
    if (prospective > limit.limitStroops) {
      throw new PolicyViolationError(
        `${this.label[0]!.toUpperCase()}${this.label.slice(1)} "${key}" budget exceeded: ` +
          `spending ${stroopsToString(stroops)} would bring the window total to ` +
          `${stroopsToString(prospective)}, above its limit of ${stroopsToString(limit.limitStroops)}`
      );
    }

    const id = randomUUID();
    this.entries.push({ id, scope: key, stroops, timestampMs: now, committed: false });
    return id;
  }

  /** Confirm a reservation after the payment succeeded. Unknown ids are ignored. */
  commit(id: string): void {
    const entry = this.entries.find((e) => e.id === id);
    if (entry) entry.committed = true;
  }

  /** Cancel a reservation after the payment failed. Unknown ids are ignored. */
  release(id: string): void {
    this.entries = this.entries.filter((e) => e.id !== id);
  }

  /** Record an already-settled spend (e.g. restored from the ledger after a restart). */
  restore(scope: string, stroops: bigint, timestampMs: number): void {
    this.entries.push({
      id: randomUUID(),
      scope: normalizeScope(scope),
      stroops,
      timestampMs,
      committed: true,
    });
  }

  /** Committed + reserved stroops for `scope` inside its window. */
  spentStroops(scope: string, now: number = Date.now()): bigint {
    const key = normalizeScope(scope);
    const windowMs = this.limitFor(key)?.windowMs ?? Number.POSITIVE_INFINITY;
    this.prune(now);
    let sum = 0n;
    for (const e of this.entries) {
      if (e.scope === key && e.timestampMs >= now - windowMs) sum += e.stroops;
    }
    return sum;
  }

  /** Usage for every configured scope plus every scope spent in. */
  usage(now: number = Date.now()): ScopedUsage[] {
    const scopes = new Set<string>([
      ...this.currentLimits().keys(),
      ...this.entries.map((e) => e.scope),
    ]);
    return [...scopes].sort().map((scope) => {
      const limit = this.limitFor(scope);
      const spent = this.spentStroops(scope, now);
      return {
        scope,
        spent: stroopsToString(spent),
        limit: limit ? stroopsToString(limit.limitStroops) : null,
        windowMs: limit?.windowMs ?? null,
        percentUsed:
          limit && limit.limitStroops > 0n
            ? Number((spent * 10_000n) / limit.limitStroops) / 100
            : null,
      };
    });
  }

  /** Drop entries older than the longest configured window. */
  private prune(now: number): void {
    let longest = 0;
    for (const l of this.currentLimits().values()) longest = Math.max(longest, l.windowMs);
    if (longest === 0) return;
    this.entries = this.entries.filter((e) => e.timestampMs >= now - longest);
  }

  /** FOR TESTING ONLY. @internal */
  _resetForTests(): void {
    this.entries = [];
  }
}
