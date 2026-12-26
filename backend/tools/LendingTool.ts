/**
 * backend/tools/LendingTool.ts
 *
 * Optional yield on idle treasury: supply to and withdraw from a Blend (v2)
 * lending pool. OFF by default.
 *
 * Calls the pool's `submit(from, spender, to, requests)` with one request. The
 * Request shape and numeric request types (Supply = 0, Withdraw = 1) are from
 * blend-capital/blend-contracts-v2, `pool/src/pool/actions.rs` and
 * `pool/src/contract.rs`.
 *
 * Policy, all read from the environment on each call:
 * - LENDING_ENABLED=true            required; anything else refuses every action
 * - LENDING_ALLOWED_POOLS=C...,C... only these pool contracts can be used
 * - LENDING_MAX_TREASURY_PCT=20     most of the treasury (balance + supplied) that
 *                                   may sit in a pool, per asset (default 20)
 * - LENDING_MIN_SPENDING_BALANCE=N  floor used by the `rebalance` action
 *
 * The amount supplied so far is tracked in memory. It resets on restart, so a
 * restarted agent undercounts what is already in a pool; withdraw is bounded by
 * what the pool itself will release.
 */

import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { ValidationError } from '../errors';
import { loadAccount } from '../rpc_client';
import { Signer } from '../signer';
import { toAtomicUnits } from '../utils/amount';
import { SorobanInvokeTool } from './SorobanInvokeTool';

const CONTRACT_ID = /^C[A-Z2-7]{55}$/;
const DECIMAL = /^(?!0(\.0+)?$)\d+(\.\d{1,7})?$/;

/** Blend pool RequestType values (pool/src/pool/actions.rs). */
export const BLEND_REQUEST = { Supply: 0, Withdraw: 1 } as const;

export const LendingInputSchema = z.object({
  action: z.enum(['supply', 'withdraw', 'rebalance']),
  pool: z.string().regex(CONTRACT_ID, 'pool must be a contract id (C...)'),
  /** SAC contract id of the asset, as the pool knows it. */
  asset: z.string().regex(CONTRACT_ID, 'asset must be a contract id (C...)'),
  /** The same asset as a classic code, used to read the treasury balance. */
  assetCode: z.string().min(1).max(12),
  assetIssuer: z.string().optional(),
  /** Decimal string, 7 places. For `rebalance` this is ignored. */
  amount: z.string().regex(DECIMAL, 'amount must be a positive decimal').optional(),
  simulateOnly: z.boolean().default(false),
});
export type LendingInput = z.infer<typeof LendingInputSchema>;

export interface LendingPolicy {
  enabled: boolean;
  allowedPools: string[];
  maxTreasuryPct: number;
  minSpendingBalance: bigint;
}

export function readLendingPolicy(env: NodeJS.ProcessEnv = process.env): LendingPolicy {
  const pct = Number(env['LENDING_MAX_TREASURY_PCT'] ?? '20');
  return {
    enabled: env['LENDING_ENABLED'] === 'true',
    allowedPools: (env['LENDING_ALLOWED_POOLS'] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    maxTreasuryPct: Number.isFinite(pct) && pct > 0 && pct <= 100 ? pct : 20,
    minSpendingBalance: env['LENDING_MIN_SPENDING_BALANCE']
      ? toAtomicUnits(env['LENDING_MIN_SPENDING_BALANCE'], 7)
      : 0n,
  };
}

/**
 * Pure policy check for a supply. `balance` and `supplied` are atomic units of
 * the asset. Throws when the supply would put more than the allowed share of
 * the treasury into the pool.
 */
export function assertSupplyAllowed(
  policy: LendingPolicy,
  pool: string,
  amount: bigint,
  balance: bigint,
  supplied: bigint
): void {
  if (!policy.enabled) throw new ValidationError('Lending is disabled (set LENDING_ENABLED=true)');
  if (!policy.allowedPools.includes(pool)) {
    throw new ValidationError('Pool is not in LENDING_ALLOWED_POOLS');
  }
  if (amount > balance) throw new ValidationError('Supply amount exceeds the spending balance');
  const treasury = balance + supplied;
  // percent as basis points to stay in integers
  const afterBps = ((supplied + amount) * 10_000n) / treasury;
  if (afterBps > BigInt(Math.round(policy.maxTreasuryPct * 100))) {
    throw new ValidationError(
      `Supplying this would put more than ${policy.maxTreasuryPct}% of the treasury in lending`
    );
  }
}

/** How much to withdraw to bring `balance` back up to the floor, bounded by `supplied`. */
export function rebalanceAmount(policy: LendingPolicy, balance: bigint, supplied: bigint): bigint {
  if (balance >= policy.minSpendingBalance) return 0n;
  const need = policy.minSpendingBalance - balance;
  return need < supplied ? need : supplied;
}

const supplied = new Map<string, bigint>();
const key = (pool: string, asset: string): string => `${pool}:${asset}`;

function requestScVal(requestType: number, asset: string, amount: bigint): xdr.ScVal {
  // A contracttype struct is a map with symbol keys in sorted order.
  const request = nativeToScVal(
    { address: Address.fromString(asset), amount, request_type: requestType },
    {
      type: {
        address: ['symbol', 'address'],
        amount: ['symbol', 'i128'],
        request_type: ['symbol', 'u32'],
      },
    }
  );
  return xdr.ScVal.scvVec([request]);
}

export class LendingTool {
  private readonly invoke: SorobanInvokeTool;

  constructor(private readonly signer: Signer) {
    this.invoke = new SorobanInvokeTool(signer);
  }

  private async spendingBalance(code: string, issuer?: string): Promise<bigint> {
    const account = await loadAccount(this.signer.publicKey());
    const line = account.balances.find((b) =>
      code === 'XLM'
        ? b.asset_type === 'native'
        : 'asset_code' in b && b.asset_code === code && (!issuer || b.asset_issuer === issuer)
    );
    return line ? toAtomicUnits(line.balance, 7) : 0n;
  }

  private async submit(input: LendingInput, requestType: number, amount: bigint) {
    const self = Address.fromString(this.signer.publicKey());
    return this.invoke.execute({
      contractId: input.pool,
      method: 'submit',
      // from, spender and to are all the agent: it supplies its own funds and
      // receives its own withdrawals.
      args: [
        nativeToScVal(self, { type: 'address' }),
        nativeToScVal(self, { type: 'address' }),
        nativeToScVal(self, { type: 'address' }),
        requestScVal(requestType, input.asset, amount),
      ],
      simulateOnly: input.simulateOnly,
    });
  }

  async execute(rawInput: unknown, assertWithinSpendingLimit?: (amount: unknown) => void) {
    const input = LendingInputSchema.parse(rawInput);
    const policy = readLendingPolicy();
    if (!policy.enabled) throw new ValidationError('Lending is disabled (set LENDING_ENABLED=true)');
    if (!policy.allowedPools.includes(input.pool)) {
      throw new ValidationError('Pool is not in LENDING_ALLOWED_POOLS');
    }
    const k = key(input.pool, input.asset);
    const inPool = supplied.get(k) ?? 0n;

    if (input.action === 'rebalance') {
      const balance = await this.spendingBalance(input.assetCode, input.assetIssuer);
      const amount = rebalanceAmount(policy, balance, inPool);
      if (amount === 0n) return { action: 'rebalance', withdrawn: '0' };
      const result = await this.submit(input, BLEND_REQUEST.Withdraw, amount);
      if (!input.simulateOnly) supplied.set(k, inPool - amount);
      return { action: 'rebalance', withdrawn: amount.toString(), ...result };
    }

    if (!input.amount) throw new ValidationError('amount is required for supply and withdraw');
    const amount = toAtomicUnits(input.amount, 7);

    if (input.action === 'supply') {
      assertWithinSpendingLimit?.(input.amount);
      const balance = await this.spendingBalance(input.assetCode, input.assetIssuer);
      assertSupplyAllowed(policy, input.pool, amount, balance, inPool);
      const result = await this.submit(input, BLEND_REQUEST.Supply, amount);
      if (!input.simulateOnly) supplied.set(k, inPool + amount);
      return { action: 'supply', ...result };
    }

    // withdraw: returns the agent's own funds, so no spending limit applies
    const result = await this.submit(input, BLEND_REQUEST.Withdraw, amount);
    if (!input.simulateOnly) supplied.set(k, amount > inPool ? 0n : inPool - amount);
    return { action: 'withdraw', ...result };
  }
}
