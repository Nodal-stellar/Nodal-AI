/**
 * backend/x402/serviceCatalog.ts
 *
 * Owner-approved x402 services (#1167).
 *
 * An owner approves a service once ("this weather API, up to 0.002 USDC per
 * call, 500 calls a day") and the agent then pays it freely within that.
 * Anything not in the catalog, or outside its limits, is held for approval.
 *
 * The catalog is opt-in: while it has no entries the guard allows everything,
 * so existing deployments behave as before. Once an entry exists, every x402
 * payment must match one.
 */

import { randomUUID } from 'crypto';
import { z } from 'zod';
import { loadAgentState, saveAgentState } from '../persistence';
import { toStroops, tryToStroops } from '../utils/amount';
import type { GuardDecision, X402Guard, X402PaymentContext } from './guards';

const STATE_KEY = 'x402_service_catalog';

const PriceSchema = z
  .string()
  .regex(/^(?!0(\.0+)?$)\d+(\.\d{1,7})?$/, 'must be a positive decimal with up to 7 decimals');

export const CatalogEntryInputSchema = z.strictObject({
  /** Service origin, e.g. "https://api.weather.example". Exact match. */
  origin: z
    .string()
    .url()
    .transform((v) => new URL(v).origin),
  /** Path prefixes the entry covers. "/v1/*" covers everything under /v1/. Default: all paths. */
  routes: z.array(z.string().startsWith('/')).default(['/*']),
  /** Highest price per call, in asset units (e.g. "0.002"). */
  maxPrice: PriceSchema,
  /** Calls allowed per UTC day. */
  dailyCap: z.number().int().positive(),
  /** Optional ceiling on total spend per UTC day, in asset units. */
  dailyBudget: PriceSchema.optional(),
  category: z.string().min(1).max(50).default('general'),
  enabled: z.boolean().default(true),
});
export type CatalogEntryInput = z.infer<typeof CatalogEntryInputSchema>;

export interface CatalogEntry extends CatalogEntryInput {
  id: string;
}

interface Usage {
  day: string;
  calls: number;
  spentStroops: string; // bigint as string for JSON
}

function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** "/v1/*" matches "/v1/a" and "/v1"; "/v1" matches only "/v1" and "/v1/..." children. */
export function routeMatches(pattern: string, path: string): boolean {
  if (pattern === '/*') return true;
  if (pattern.endsWith('/*')) {
    const base = pattern.slice(0, -2);
    return path === base || path.startsWith(base + '/');
  }
  return path === pattern || path.startsWith(pattern.replace(/\/$/, '') + '/');
}

export class ServiceCatalog {
  private entries: CatalogEntry[] = [];
  private usage = new Map<string, Usage>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  /** Load persisted entries and today's usage (best effort). */
  load(): void {
    try {
      const raw = loadAgentState(STATE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { entries?: CatalogEntry[]; usage?: Record<string, Usage> };
      this.entries = parsed.entries ?? [];
      this.usage = new Map(Object.entries(parsed.usage ?? {}));
    } catch {
      this.entries = [];
      this.usage = new Map();
    }
  }

  private save(): void {
    try {
      saveAgentState(STATE_KEY, JSON.stringify({ entries: this.entries, usage: Object.fromEntries(this.usage) }));
    } catch {
      // Persistence is best effort; the in-memory catalog keeps working.
    }
  }

  list(): Array<CatalogEntry & { usedToday: { calls: number; spent: string } }> {
    return this.entries.map((e) => {
      const u = this.usageToday(e.id);
      return { ...e, usedToday: { calls: u.calls, spent: (BigInt(u.spentStroops) / 10_000_000n).toString() + '.' + (BigInt(u.spentStroops) % 10_000_000n).toString().padStart(7, '0') } };
    });
  }

  get size(): number {
    return this.entries.length;
  }

  add(input: unknown): CatalogEntry {
    const entry: CatalogEntry = { id: randomUUID(), ...CatalogEntryInputSchema.parse(input) };
    this.entries.push(entry);
    this.save();
    return entry;
  }

  update(id: string, patch: unknown): CatalogEntry | undefined {
    const index = this.entries.findIndex((e) => e.id === id);
    if (index < 0) return undefined;
    const { id: _ignored, ...current } = this.entries[index]!;
    const merged = CatalogEntryInputSchema.parse({ ...current, ...(patch as object) });
    this.entries[index] = { id, ...merged };
    this.save();
    return this.entries[index];
  }

  remove(id: string): boolean {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    this.usage.delete(id);
    if (this.entries.length === before) return false;
    this.save();
    return true;
  }

  clear(): void {
    this.entries = [];
    this.usage.clear();
  }

  private usageToday(id: string): Usage {
    const day = utcDay(this.now());
    const u = this.usage.get(id);
    return u && u.day === day ? u : { day, calls: 0, spentStroops: '0' };
  }

  /** The entry that covers this payment's origin and path, if any. */
  match(ctx: Pick<X402PaymentContext, 'origin' | 'path'>): CatalogEntry | undefined {
    return this.entries.find((e) => e.origin === ctx.origin && e.routes.some((r) => routeMatches(r, ctx.path)));
  }

  /** Decide one payment: allow when it matches an enabled entry within its limits. */
  evaluate(ctx: X402PaymentContext): GuardDecision {
    if (this.entries.length === 0) return { action: 'allow' };

    const entry = this.match(ctx);
    if (!entry) {
      return { action: 'hold', reason: `${ctx.origin}${ctx.path} is not in the service catalog`, details: { origin: ctx.origin, path: ctx.path } };
    }
    if (!entry.enabled) {
      return { action: 'hold', reason: `catalog entry for ${entry.origin} is disabled`, details: { entryId: entry.id } };
    }
    const max = toStroops(entry.maxPrice);
    if (ctx.amountStroops > max) {
      return {
        action: 'hold',
        reason: `price is above the allowlisted maximum of ${entry.maxPrice} for ${entry.origin}`,
        details: { entryId: entry.id, maxPrice: entry.maxPrice },
      };
    }
    const used = this.usageToday(entry.id);
    if (used.calls >= entry.dailyCap) {
      return { action: 'hold', reason: `daily call cap of ${entry.dailyCap} reached for ${entry.origin}`, details: { entryId: entry.id, calls: used.calls } };
    }
    if (entry.dailyBudget !== undefined) {
      const budget = tryToStroops(entry.dailyBudget) ?? 0n;
      if (BigInt(used.spentStroops) + ctx.amountStroops > budget) {
        return { action: 'hold', reason: `daily budget of ${entry.dailyBudget} would be exceeded for ${entry.origin}`, details: { entryId: entry.id } };
      }
    }
    return { action: 'allow' };
  }

  /** Count a settled payment against its entry's daily limits. */
  recordPayment(ctx: X402PaymentContext): void {
    const entry = this.match(ctx);
    if (!entry) return;
    const u = this.usageToday(entry.id);
    this.usage.set(entry.id, { day: u.day, calls: u.calls + 1, spentStroops: (BigInt(u.spentStroops) + ctx.amountStroops).toString() });
    this.save();
  }
}

/** The process-wide catalog the agent consults. */
export const serviceCatalog = new ServiceCatalog();

/** Guard adapter: hold what the catalog does not cover. */
export class CatalogGuard implements X402Guard {
  readonly name = 'service-catalog';
  constructor(private readonly catalog: ServiceCatalog = serviceCatalog) {}
  evaluate(ctx: X402PaymentContext): GuardDecision {
    return this.catalog.evaluate(ctx);
  }
  onSettled(ctx: X402PaymentContext): void {
    this.catalog.recordPayment(ctx);
  }
}
