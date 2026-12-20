/**
 * backend/pricing/usdLimiter.ts
 *
 * A global USD limit across every asset (#1158).
 *
 * Owners think in dollars: "max $100/day across everything". With
 * USD_SPENDING_LIMIT set, every value-moving task is converted to USD using
 * on-chain prices and counted in a rolling window (SPENDING_WINDOW_MS). The
 * limit sits on top of the per-asset limits; it never loosens them.
 *
 * Fail closed:
 *   - a task that would take the window over the limit is refused;
 *   - a task whose asset has no fresh price (none found, or too old) is HELD for
 *     approval with the reason, never paid unchecked.
 *
 *   USD_SPENDING_LIMIT   decimal USD amount per window; unset disables the limit
 */

import { randomUUID } from 'crypto';
import { config } from '../config';
import { PolicyViolationError } from '../errors';
import { DexPriceSource, ReflectorPriceSource, freshUsdPrice, type PriceSource } from './usdPrices';

export interface UsdSpend {
  amount: string;
  assetKey: string;
}

export type UsdCheck = { usd: number; hold?: undefined } | { usd?: undefined; hold: string };

export interface UsdLimiterOptions {
  /** USD per window; `null` disables the limit. Defaults to USD_SPENDING_LIMIT. */
  limitUsd?: number | null;
  windowMs?: number;
  sources?: readonly PriceSource[];
  maxAgeMs?: number;
  now?: () => Date;
}

interface Entry {
  at: number;
  usd: number;
  pending: boolean;
}

const round = (n: number): number => Math.round(n * 1e6) / 1e6;

export class UsdLimiter {
  private readonly entries = new Map<string, Entry>();
  private readonly opts: UsdLimiterOptions;

  constructor(options: UsdLimiterOptions = {}) {
    this.opts = options;
  }

  private get limit(): number | null {
    if (this.opts.limitUsd !== undefined) return this.opts.limitUsd;
    // eslint-disable-next-line no-restricted-properties
    const n = Number(process.env.USD_SPENDING_LIMIT);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  get enabled(): boolean {
    return this.limit !== null;
  }

  private now(): Date {
    return (this.opts.now ?? (() => new Date()))();
  }

  private sources(): readonly PriceSource[] {
    return this.opts.sources ?? [new ReflectorPriceSource(), new DexPriceSource()];
  }

  /** USD counted in the current window, committed and pending. */
  used(): number {
    const cutoff = this.now().getTime() - (this.opts.windowMs ?? config.SPENDING_WINDOW_MS);
    let total = 0;
    for (const [id, e] of this.entries) {
      if (e.at < cutoff) this.entries.delete(id);
      else total += e.usd;
    }
    return round(total);
  }

  /**
   * Convert a task's spends to USD and check the limit.
   * @returns `{ usd }` when it fits, or `{ hold }` when a price is missing or stale.
   * @throws PolicyViolationError when it would exceed the limit.
   */
  async check(spends: readonly UsdSpend[]): Promise<UsdCheck | null> {
    const limit = this.limit;
    if (limit === null || spends.length === 0) return null;

    let usd = 0;
    for (const spend of spends) {
      const amount = Number(spend.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const price = await freshUsdPrice(spend.assetKey, this.sources(), this.opts.maxAgeMs, this.now());
      if (!price.ok) {
        return { hold: `USD limit cannot be checked: ${price.detail}${price.reason === 'stale' ? ' (stale price, not paying unchecked)' : ''}` };
      }
      usd += amount * price.point.usdPerUnit;
    }
    usd = round(usd);

    const used = this.used();
    if (used + usd > limit) {
      throw new PolicyViolationError(
        `USD spending limit exceeded: this payment is about $${usd.toFixed(2)}, $${used.toFixed(2)} is already used in the window, the limit is $${limit.toFixed(2)}`
      );
    }
    return { usd };
  }

  /** Count `usd` as pending until the task finishes. */
  reserve(usd: number): string {
    const id = randomUUID();
    this.entries.set(id, { at: this.now().getTime(), usd, pending: true });
    return id;
  }

  commit(id: string): void {
    const e = this.entries.get(id);
    if (e) e.pending = false;
  }

  release(id: string): void {
    this.entries.delete(id);
  }
}

/** The process-wide limiter the agent consults. */
export const usdLimiter = new UsdLimiter();
