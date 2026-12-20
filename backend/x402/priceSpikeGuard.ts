/**
 * backend/x402/priceSpikeGuard.ts
 *
 * Price-spike guard for x402 (#1157).
 *
 * X402_MAX_PRICE is one global cap. A service that normally costs 0.001 USDC
 * could suddenly ask 5 USDC and still be under it. This guard remembers what
 * each origin and route has recently charged, and holds a payment whose price is
 * more than a multiple of the median of those prices. The hold's reason carries
 * the history, so the approver sees what "usual" was.
 *
 * Settings (environment, all optional):
 *   X402_SPIKE_MULTIPLIER   hold above this many times the median (default 5)
 *   X402_SPIKE_MIN_SAMPLES  prices needed before the guard acts (default 3)
 *
 * A route with fewer than the minimum number of recorded prices is allowed:
 * there is no "usual" yet. Prices are recorded only for settled payments, so a
 * held or refused quote never becomes the new normal.
 */

import { loadAgentState, saveAgentState } from '../persistence';
import type { GuardDecision, X402Guard, X402PaymentContext } from './guards';

const STATE_KEY = 'x402_price_history';
const MAX_SAMPLES_PER_ROUTE = 20;
const MAX_ROUTES = 500;

export interface PriceSpikeOptions {
  multiplier?: number;
  minSamples?: number;
  /** Persist history in the agent's state store. Default true. */
  persist?: boolean;
}

function envNumber(name: string, fallback: number): number {
  // eslint-disable-next-line no-restricted-properties
  const raw = process.env[name];
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Same route, whatever the ids in it: /items/123 and /items/456 share a key. */
export function routeKey(origin: string, path: string): string {
  const generic = path
    .split('/')
    .map((seg) => (/^\d+$/.test(seg) || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(seg) || /^[0-9a-f]{24,}$/i.test(seg) ? ':id' : seg))
    .join('/');
  return `${origin}${generic}`;
}

export function medianOf(values: readonly bigint[]): bigint {
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2n;
}

/** 7-decimal stroops as a decimal string, e.g. 10000n -> "0.0010000". */
function show(stroops: bigint): string {
  return `${stroops / 10_000_000n}.${(stroops % 10_000_000n).toString().padStart(7, '0')}`;
}

export class PriceSpikeGuard implements X402Guard {
  readonly name = 'price-spike';
  private readonly multiplier: bigint;
  private readonly minSamples: number;
  private readonly persist: boolean;
  private history = new Map<string, bigint[]>();

  constructor(options: PriceSpikeOptions = {}) {
    // Whole-number multipliers keep the comparison exact in bigint.
    this.multiplier = BigInt(Math.max(1, Math.round(options.multiplier ?? envNumber('X402_SPIKE_MULTIPLIER', 5))));
    this.minSamples = Math.max(1, Math.floor(options.minSamples ?? envNumber('X402_SPIKE_MIN_SAMPLES', 3)));
    this.persist = options.persist ?? true;
    if (this.persist) this.load();
  }

  private load(): void {
    try {
      const raw = loadAgentState(STATE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, string[]>;
      this.history = new Map(Object.entries(parsed).map(([k, v]) => [k, v.map((s) => BigInt(s))]));
    } catch {
      this.history = new Map();
    }
  }

  private save(): void {
    if (!this.persist) return;
    try {
      saveAgentState(STATE_KEY, JSON.stringify(Object.fromEntries([...this.history].map(([k, v]) => [k, v.map(String)]))));
    } catch {
      // Best effort.
    }
  }

  /** Recent prices for a route, oldest first. */
  prices(origin: string, path: string): bigint[] {
    return [...(this.history.get(routeKey(origin, path)) ?? [])];
  }

  evaluate(ctx: X402PaymentContext): GuardDecision {
    const prices = this.prices(ctx.origin, ctx.path);
    if (prices.length < this.minSamples) return { action: 'allow' };

    const median = medianOf(prices);
    if (median > 0n && ctx.amountStroops > median * this.multiplier) {
      const ratio = Number(ctx.amountStroops) / Number(median);
      const recent = prices.slice(-5).map(show).join(', ');
      return {
        action: 'hold',
        reason:
          `price ${show(ctx.amountStroops)} is ${ratio.toFixed(ratio >= 10 ? 0 : 1)}x the usual ${show(median)} ` +
          `for ${ctx.origin}${ctx.path} (median of ${prices.length} recent payments; last ${Math.min(5, prices.length)}: ${recent})`,
        details: { median: show(median), multiplier: Number(this.multiplier), history: prices.map(show) },
      };
    }
    return { action: 'allow' };
  }

  onSettled(ctx: X402PaymentContext): void {
    const key = routeKey(ctx.origin, ctx.path);
    const prices = [...(this.history.get(key) ?? []), ctx.amountStroops].slice(-MAX_SAMPLES_PER_ROUTE);
    this.history.delete(key); // re-insert so the most recently used routes are last
    this.history.set(key, prices);
    while (this.history.size > MAX_ROUTES) this.history.delete(this.history.keys().next().value as string);
    this.save();
  }
}
