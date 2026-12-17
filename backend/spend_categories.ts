/**
 * backend/spend_categories.ts
 *
 * Spend categories and per-category budgets (#1149).
 *
 * Real budgets are by purpose, not only by asset: "at most 20/day on data
 * APIs, 500/week on contractors". A value-moving task carries an optional
 * category:
 *
 *   1. `task.category` (or `payload.category`) when the caller names one;
 *   2. otherwise, for x402 payments, the category of the paid route in the
 *      service catalog (SERVICE_CATALOG_CATEGORIES);
 *   3. otherwise none — category limits do not apply.
 *
 * Limits come from SPENDING_CATEGORY_LIMITS, e.g.
 * `data-apis:20:1d,contractors:500:7d`. A limit is counted in fiat when a
 * price for the asset is configured in FIAT_PRICES, otherwise in units of the
 * asset spent.
 */

import { config } from './config';
import { normalizeScope, parseScopedLimits, ScopedBudgetTracker, type ScopedLimit } from './budgets';
import { STROOPS_PER_UNIT, toStroops, tryToStroops } from './utils/amount';

// ─── Config parsing (memoised on the raw string) ─────────────────────────────

let _limitsRaw: string | undefined;
let _limitsWindow: number | undefined;
let _limits = new Map<string, ScopedLimit>();

/** Category → limit, parsed from SPENDING_CATEGORY_LIMITS. */
export function categoryLimits(): Map<string, ScopedLimit> {
  const raw = config.SPENDING_CATEGORY_LIMITS;
  if (raw !== _limitsRaw || config.SPENDING_WINDOW_MS !== _limitsWindow) {
    _limits = parseScopedLimits(raw, config.SPENDING_WINDOW_MS);
    _limitsRaw = raw;
    _limitsWindow = config.SPENDING_WINDOW_MS;
  }
  return _limits;
}

/** One service-catalog entry: a host or URL prefix and its category. */
export interface CatalogEntry {
  match: string;
  category: string;
}

/**
 * Parse SERVICE_CATALOG_CATEGORIES: comma-separated `match=category`, where
 * `match` is a hostname (`api.weather.com`) or a URL prefix
 * (`https://api.example.com/v1/search`).
 */
export function parseServiceCatalog(raw: string | undefined): CatalogEntry[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const idx = entry.lastIndexOf('=');
      if (idx <= 0 || idx === entry.length - 1) {
        throw new Error(`Invalid service catalog entry "${entry}" (expected match=category)`);
      }
      return {
        match: entry.slice(0, idx).trim().toLowerCase(),
        category: normalizeScope(entry.slice(idx + 1)),
      };
    });
}

/**
 * Category of an x402 route according to the service catalog. The longest
 * matching URL prefix wins; a bare hostname matches that host and its
 * subdomains.
 */
export function categoryForUrl(
  url: string,
  catalog: CatalogEntry[] = parseServiceCatalog(config.SERVICE_CATALOG_CATEGORIES)
): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  const full = url.toLowerCase();
  const host = parsed.hostname.toLowerCase();

  let best: CatalogEntry | undefined;
  for (const entry of catalog) {
    const isPrefix = entry.match.includes('://');
    const hit = isPrefix
      ? full.startsWith(entry.match)
      : host === entry.match || host.endsWith(`.${entry.match}`);
    if (hit && (!best || entry.match.length > best.match.length)) best = entry;
  }
  return best?.category;
}

// ─── Task category resolution ────────────────────────────────────────────────

interface CategorisableTask {
  type: string;
  payload: unknown;
  category?: string | undefined;
}

/** The resource URL an x402 payment is for, if the payload names one. */
function x402ResourceUrl(payload: Record<string, unknown>): string | undefined {
  const challenge = (payload.challenge ?? {}) as Record<string, unknown>;
  for (const candidate of [payload.resource, payload.url, challenge.resource, challenge.url]) {
    if (typeof candidate === 'string' && candidate.length > 0) return candidate;
  }
  return undefined;
}

/** The category a task's spend is charged to, or undefined when uncategorised. */
export function resolveTaskCategory(task: CategorisableTask): string | undefined {
  if (typeof task.category === 'string' && task.category.trim()) {
    return normalizeScope(task.category);
  }
  const p = (task.payload ?? {}) as Record<string, unknown>;
  if (typeof p.category === 'string' && p.category.trim()) return normalizeScope(p.category);
  if (task.type === 'x402_respond') {
    const url = x402ResourceUrl(p);
    if (url) return categoryForUrl(url);
  }
  return undefined;
}

// ─── Fiat valuation ──────────────────────────────────────────────────────────

/** Parse FIAT_PRICES: comma-separated `ASSET_CODE:price`, e.g. `XLM:0.12,USDC:1`. */
export function parseFiatPrices(raw: string | undefined): Map<string, string> {
  const prices = new Map<string, string>();
  if (!raw) return prices;
  for (const entry of raw.split(',')) {
    const [code, price] = entry.trim().split(':');
    if (code && price && tryToStroops(price) !== null) prices.set(code.toUpperCase(), price);
  }
  return prices;
}

/** Asset code part of an asset key ("XLM" or "CODE:ISSUER"). */
export function assetCodeOf(assetKey: string): string {
  return (assetKey.split(':')[0] ?? assetKey).toUpperCase();
}

/**
 * Fiat value of `stroops` of `assetKey` in stroops of the fiat currency, or
 * null when no price is configured for the asset.
 */
export function fiatValueStroops(
  stroops: bigint,
  assetKey: string,
  prices: Map<string, string> = parseFiatPrices(config.FIAT_PRICES)
): bigint | null {
  const price = prices.get(assetCodeOf(assetKey));
  if (!price) return null;
  return (stroops * toStroops(price)) / STROOPS_PER_UNIT;
}

/** Amount a spend counts against a category limit: fiat when priced, else raw units. */
export function categoryChargeStroops(stroops: bigint, assetKey: string): bigint {
  return fiatValueStroops(stroops, assetKey) ?? stroops;
}

// ─── Singleton ───────────────────────────────────────────────────────────────

/** Process-wide category budget tracker. Uncategorised or unlimited categories pass. */
export const categoryBudget = new ScopedBudgetTracker(() => categoryLimits(), 'category');
