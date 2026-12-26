/**
 * backend/payee_trust.ts
 *
 * Payee trust checks (#1156).
 *
 * Paying an address for the first time is the riskiest moment, and allow/deny
 * lists have nothing in between. This tracks which destinations the agent has
 * paid before and HOLDS (for human approval) a first payment above a small
 * amount, or any payment to a flagged destination. Each reason is shown with
 * the approval so the approver knows why it was held.
 *
 * Opt-in: nothing is checked until PAYEE_TRUST_THRESHOLD is set.
 *
 *   PAYEE_TRUST_THRESHOLD         first payment to a new payee above this amount is held
 *   PAYEE_MIN_ACCOUNT_AGE_DAYS    optional; a new payee younger than this is noted as a reason
 *   PAYEE_REQUIRE_HOME_DOMAIN     optional "true"; a new payee with no home domain is noted
 *   PAYEE_FLAG_LIST_FILE          optional; one flagged G-address per line (# comments)
 *   PAYEE_FLAG_LIST_URL           optional; https URL returning the same format
 *
 * The age, home-domain and flag-list facts are added as reasons for a held
 * payment; on their own they never hold a payee that was already paid, except
 * that a flagged address is always held.
 */

import { existsSync, readFileSync } from 'fs';
import { horizonServer, loadAccount } from './rpc_client';
import { loadAgentState, saveAgentState } from './persistence';
import { tryToStroops } from './utils/amount';

const STATE_KEY = 'payee_history';
const MAX_PAYEES = 5000;
const FLAG_LIST_TTL_MS = 15 * 60 * 1000;

export interface PayeeHistoryEntry {
  firstPaidAt: string;
  lastPaidAt: string;
  payments: number;
}

export interface AccountFacts {
  exists: boolean;
  createdAt?: Date | undefined;
  homeDomain?: string | null | undefined;
}
export type AccountLookup = (address: string) => Promise<AccountFacts>;

/** One payment a task would make. */
export interface PlannedPayment {
  destination: string;
  amount: string;
}

/** The payments a task would make, read from its payload. Unknown shapes yield none. */
export function extractPayments(taskType: string, payload: unknown): PlannedPayment[] {
  const p = (payload ?? {}) as Record<string, unknown>;
  const one = (destination: unknown, amount: unknown): PlannedPayment[] =>
    typeof destination === 'string' && typeof amount === 'string' ? [{ destination, amount }] : [];
  switch (taskType) {
    case 'stellar_payment':
    case 'multisig_payment':
      return one(p.destination, p.amount);
    case 'x402_respond':
      return one(p.payTo ?? p.destination, p.amount);
    case 'path_payment':
      return one(p.destination, p.destAmount);
    case 'batch_payment':
      return Array.isArray(p.payments)
        ? p.payments.flatMap((q) => one((q as Record<string, unknown>)?.destination, (q as Record<string, unknown>)?.amount))
        : [];
    default:
      return [];
  }
}

export interface PayeeTrustOptions {
  /** Amount above which a first payment is held. `null` disables the checks. */
  threshold?: string | null;
  minAccountAgeDays?: number | undefined;
  requireHomeDomain?: boolean;
  lookup?: AccountLookup;
  /** Flagged addresses; defaults to the configured file and URL. */
  flaggedAddresses?: () => Promise<ReadonlySet<string>>;
  now?: () => Date;
  persist?: boolean;
}

function envValue(name: string): string | undefined {
  // eslint-disable-next-line no-restricted-properties
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

function parseFlagList(text: string): Set<string> {
  return new Set(
    text
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*/, '').trim())
      .filter((l) => /^G[A-Z2-7]{55}$/.test(l))
  );
}

async function defaultLookup(address: string): Promise<AccountFacts> {
  let account;
  try {
    account = await loadAccount(address);
  } catch {
    return { exists: false };
  }
  let createdAt: Date | undefined;
  try {
    const page = await horizonServer.operations().forAccount(address).order('asc').limit(1).call();
    const first = (page.records[0] as { created_at?: string } | undefined)?.created_at;
    if (first) createdAt = new Date(first);
  } catch {
    // Age is a nice-to-have fact; its absence never changes a decision.
  }
  return { exists: true, createdAt, homeDomain: (account as { home_domain?: string }).home_domain ?? null };
}

export class PayeeTrust {
  private history = new Map<string, PayeeHistoryEntry>();
  private flagCache: { at: number; set: Set<string> } | null = null;
  private readonly opts: PayeeTrustOptions;

  constructor(options: PayeeTrustOptions = {}) {
    this.opts = options;
    if (options.persist ?? true) this.load();
  }

  private get threshold(): bigint | null {
    const t = this.opts.threshold === undefined ? envValue('PAYEE_TRUST_THRESHOLD') : (this.opts.threshold ?? undefined);
    return t ? tryToStroops(t) : null;
  }

  get enabled(): boolean {
    return this.threshold !== null;
  }

  private now(): Date {
    return (this.opts.now ?? (() => new Date()))();
  }

  private load(): void {
    try {
      const raw = loadAgentState(STATE_KEY);
      if (raw) this.history = new Map(Object.entries(JSON.parse(raw) as Record<string, PayeeHistoryEntry>));
    } catch {
      this.history = new Map();
    }
  }

  private save(): void {
    if (this.opts.persist === false) return;
    try {
      saveAgentState(STATE_KEY, JSON.stringify(Object.fromEntries(this.history)));
    } catch {
      // Best effort.
    }
  }

  /** What is known about a payee, or undefined when it has never been paid. */
  known(destination: string): PayeeHistoryEntry | undefined {
    return this.history.get(destination);
  }

  private async flagged(): Promise<ReadonlySet<string>> {
    if (this.opts.flaggedAddresses) return this.opts.flaggedAddresses();
    const now = Date.now();
    if (this.flagCache && now - this.flagCache.at < FLAG_LIST_TTL_MS) return this.flagCache.set;
    const set = new Set<string>();
    const file = envValue('PAYEE_FLAG_LIST_FILE');
    if (file && existsSync(file)) for (const a of parseFlagList(readFileSync(file, 'utf8'))) set.add(a);
    const url = envValue('PAYEE_FLAG_LIST_URL');
    if (url && url.startsWith('https://')) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (res.ok) for (const a of parseFlagList(await res.text())) set.add(a);
      } catch {
        // An unreachable list never blocks payments; the file list still applies.
      }
    }
    this.flagCache = { at: now, set };
    return set;
  }

  /**
   * Reasons to hold these payments for approval; empty when they can go ahead.
   * Never throws: a failed lookup only means fewer reasons.
   */
  async assess(payments: readonly PlannedPayment[]): Promise<string[]> {
    const threshold = this.threshold;
    const flagged = threshold === null && !envValue('PAYEE_FLAG_LIST_FILE') && !envValue('PAYEE_FLAG_LIST_URL')
      ? new Set<string>()
      : await this.flagged();
    if (threshold === null && flagged.size === 0) return [];

    const reasons: string[] = [];
    const seen = new Set<string>();
    for (const { destination, amount } of payments) {
      if (seen.has(destination)) continue;
      seen.add(destination);

      if (flagged.has(destination)) {
        reasons.push(`${destination} is on the flagged-payee list`);
        continue;
      }
      if (threshold === null || this.known(destination)) continue;

      const stroops = tryToStroops(amount);
      if (stroops === null || stroops <= threshold) continue;

      const facts: string[] = [`first payment to ${destination}`, `amount ${amount} is above ${this.opts.threshold ?? envValue('PAYEE_TRUST_THRESHOLD')}`];
      try {
        const info = await (this.opts.lookup ?? defaultLookup)(destination);
        if (!info.exists) facts.push('the account does not exist yet');
        if (info.createdAt) {
          const days = Math.floor((this.now().getTime() - info.createdAt.getTime()) / 86_400_000);
          const min = this.opts.minAccountAgeDays ?? Number(envValue('PAYEE_MIN_ACCOUNT_AGE_DAYS') ?? NaN);
          facts.push(`account is ${days} day(s) old${Number.isFinite(min) && days < min ? ` (under ${min})` : ''}`);
        }
        const needHome = this.opts.requireHomeDomain ?? envValue('PAYEE_REQUIRE_HOME_DOMAIN') === 'true';
        if (info.exists) facts.push(info.homeDomain ? `home domain ${info.homeDomain}` : needHome ? 'no home domain set' : 'no home domain');
      } catch {
        facts.push('account details could not be looked up');
      }
      reasons.push(facts.join('; '));
    }
    return reasons;
  }

  /** Remember payees after a payment succeeded, so the next one is "known". */
  recordPayment(destinations: readonly string[]): void {
    const nowIso = this.now().toISOString();
    for (const d of new Set(destinations)) {
      const prev = this.history.get(d);
      this.history.delete(d);
      this.history.set(d, { firstPaidAt: prev?.firstPaidAt ?? nowIso, lastPaidAt: nowIso, payments: (prev?.payments ?? 0) + 1 });
    }
    while (this.history.size > MAX_PAYEES) this.history.delete(this.history.keys().next().value as string);
    this.save();
  }
}

/** The process-wide instance the agent consults. */
export const payeeTrust = new PayeeTrust();
