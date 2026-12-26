/**
 * backend/sponsor.ts
 *
 * Fee sponsorship: pay the network fee for other people's agents by wrapping
 * their signed transaction in a fee-bump, so an agent that holds only USDC can
 * still transact. Built on FeeBumpTool.
 *
 * Each sponsored user is identified by a Bearer token and has:
 * - a daily fee budget (SPONSOR_DAILY_BUDGET_STROOPS, default 1,000,000 = 0.1 XLM),
 * - a per-transaction fee ceiling (SPONSOR_MAX_FEE_STROOPS, default 100,000),
 * - an allow-list of operation types (SPONSOR_ALLOWED_OPS, default
 *   payment, pathPaymentStrictSend, pathPaymentStrictReceive, changeTrust),
 * - a request rate limit (SPONSOR_RATE_PER_MINUTE, default 10).
 *
 * Users are configured with SPONSOR_TOKENS="name:<sha256 hex of token>,...", the
 * same shape as APPROVER_TOKENS. With none configured the service is off.
 * The budget is the sponsor's money at risk, so it is reserved before the
 * fee-bump is submitted and refunded if submission fails. Counters are in
 * memory and reset on restart.
 */

import { createHash, timingSafeEqual } from 'crypto';
import { BASE_FEE, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';

export interface SponsorPolicy {
  dailyBudget: bigint;
  maxFee: bigint;
  allowedOps: string[];
  ratePerMinute: number;
}

export function readSponsorPolicy(env: NodeJS.ProcessEnv = process.env): SponsorPolicy {
  const num = (v: string | undefined, d: number): number => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : d;
  };
  return {
    dailyBudget: BigInt(num(env['SPONSOR_DAILY_BUDGET_STROOPS'], 1_000_000)),
    maxFee: BigInt(num(env['SPONSOR_MAX_FEE_STROOPS'], 100_000)),
    allowedOps: (env['SPONSOR_ALLOWED_OPS'] ?? 'payment,pathPaymentStrictSend,pathPaymentStrictReceive,changeTrust')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    ratePerMinute: num(env['SPONSOR_RATE_PER_MINUTE'], 10),
  };
}

/** Name of the sponsored user whose token hash matches, or null. */
export function identifySponsoredUser(
  token: string | undefined,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (!token) return null;
  const given = createHash('sha256').update(token).digest();
  for (const pair of (env['SPONSOR_TOKENS'] ?? '').split(',')) {
    const [name, hash] = pair.trim().split(':');
    if (!name || !hash) continue;
    const expected = Buffer.from(hash, 'hex');
    if (expected.length === given.length && timingSafeEqual(expected, given)) return name;
  }
  return null;
}

/** The fee FeeBumpTool will set (multiplier 2): (ops + 1) * max(2 * per-op fee, base fee). */
export function estimateBumpFee(innerFee: number, operationCount: number): bigint {
  const ops = Math.max(operationCount, 1);
  const feePerOp = Math.ceil(innerFee / ops);
  const perOp = Math.max(feePerOp * 2, parseInt(BASE_FEE, 10));
  return BigInt((ops + 1) * perOp);
}

export interface SponsorDecision {
  ok: boolean;
  reason?: string;
  fee?: bigint;
}

/** Pure rule check for one inner transaction. */
export function checkSponsorRules(
  inner: Transaction,
  policy: SponsorPolicy,
  spentToday: bigint
): SponsorDecision {
  if (inner.signatures.length === 0) return { ok: false, reason: 'The inner transaction must already be signed by its source account' };
  const disallowed = inner.operations.find((op) => !policy.allowedOps.includes(op.type));
  if (disallowed) return { ok: false, reason: `Operation type ${disallowed.type} is not sponsored` };
  const fee = estimateBumpFee(parseInt(inner.fee, 10), inner.operations.length);
  if (fee > policy.maxFee) return { ok: false, reason: `Fee ${fee} exceeds the per-transaction ceiling ${policy.maxFee}` };
  if (spentToday + fee > policy.dailyBudget) return { ok: false, reason: 'Daily fee budget exhausted' };
  return { ok: true, fee };
}

interface UserState {
  day: string;
  spent: bigint;
  sponsored: number;
  rejected: number;
  recent: number[];
}

const users = new Map<string, UserState>();

function state(user: string, now: number): UserState {
  const day = new Date(now).toISOString().slice(0, 10);
  let s = users.get(user);
  if (!s) {
    s = { day, spent: 0n, sponsored: 0, rejected: 0, recent: [] };
    users.set(user, s);
  }
  if (s.day !== day) {
    s.day = day;
    s.spent = 0n;
  }
  return s;
}

export class SponsorError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/**
 * Validate, reserve budget, submit through `submit`, and refund on failure.
 * `submit` is FeeBumpTool.execute in production.
 */
export async function sponsor(
  user: string,
  innerTxXdr: string,
  networkPassphrase: string,
  submit: (xdr: string) => Promise<{ txHash: string; ledger: number }>,
  policy: SponsorPolicy = readSponsorPolicy(),
  now: number = Date.now()
): Promise<{ txHash: string; ledger: number; fee: string }> {
  const s = state(user, now);
  s.recent = s.recent.filter((t) => now - t < 60_000);
  if (s.recent.length >= policy.ratePerMinute) {
    s.rejected++;
    throw new SponsorError('Too many sponsorship requests; slow down', 429);
  }
  s.recent.push(now);

  let inner: Transaction;
  try {
    const parsed = TransactionBuilder.fromXDR(innerTxXdr, networkPassphrase);
    if (!('operations' in parsed) || 'innerTransaction' in parsed) throw new Error('not a plain transaction');
    inner = parsed as Transaction;
  } catch {
    s.rejected++;
    throw new SponsorError('innerTxXdr is not a valid transaction for this network', 400);
  }

  const decision = checkSponsorRules(inner, policy, s.spent);
  if (!decision.ok || decision.fee === undefined) {
    s.rejected++;
    throw new SponsorError(decision.reason ?? 'Not sponsored', 403);
  }

  s.spent += decision.fee; // reserve
  try {
    const result = await submit(innerTxXdr);
    s.sponsored++;
    return { ...result, fee: decision.fee.toString() };
  } catch (err) {
    s.spent -= decision.fee; // refund: nothing was charged
    throw err;
  }
}

export function sponsorStats(): Record<string, { sponsored: number; rejected: number; feeSpentToday: string }> {
  return Object.fromEntries(
    [...users.entries()].map(([name, u]) => [
      name,
      { sponsored: u.sponsored, rejected: u.rejected, feeSpentToday: u.spent.toString() },
    ])
  );
}
