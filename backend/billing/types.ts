/**
 * backend/billing/types.ts
 *
 * Issue #1151: Types for usage-based metered billing, prepaid credit balances,
 * usage records, and monthly statements.
 */

import { z } from 'zod';
import { stellarPublicKeySchema } from '../utils/stellarSchemas';

export const StellarDecimalSchema = z
  .string()
  .regex(/^(?!0(\.0+)?$)\d+(\.\d{1,7})?$/, 'must be a positive Stellar decimal');

export const MeteredPlanSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(128),
  /** Price per single unit/call as a Stellar decimal, e.g. "0.005". */
  pricePerCall: StellarDecimalSchema,
  /** Asset code charged for this plan (defaults to config.X402_ASSET_CODE). */
  assetCode: z.string().min(1).max(12).optional(),
  /** Optional asset issuer for non-XLM assets. */
  assetIssuer: stellarPublicKeySchema('assetIssuer').optional(),
  /** Minimum balance threshold below which a 402 low-balance response is returned. */
  lowBalanceThreshold: z
    .string()
    .regex(/^\d+(\.\d{1,7})?$/, 'lowBalanceThreshold must be a non-negative Stellar decimal')
    .optional(),
  /** Suggested top-up amount advertised in 402 Payment Required challenges. */
  suggestedTopUp: StellarDecimalSchema.optional(),
});

export type MeteredPlan = z.infer<typeof MeteredPlanSchema>;

export interface PayerCreditAccount {
  payer: string;
  assetCode: string;
  assetIssuer?: string;
  balanceStroops: string;
  balance: string;
  totalDepositedStroops: string;
  totalDeposited: string;
  totalSpentStroops: string;
  totalSpent: string;
  updatedAt: string;
}

export interface CreditTopUpRecord {
  id: string;
  payer: string;
  assetCode: string;
  assetIssuer?: string;
  amountStroops: string;
  amount: string;
  txHash?: string;
  createdAt: string;
}

export interface UsageRecord {
  id: string;
  payer: string;
  route: string;
  method: string;
  planId: string;
  units: number;
  unitPriceStroops: string;
  costStroops: string;
  cost: string;
  assetCode: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export type DebitUsageResult =
  | {
      ok: true;
      remainingBalanceStroops: string;
      remainingBalance: string;
      usageRecord: UsageRecord;
      lowBalanceWarning: boolean;
    }
  | {
      ok: false;
      reason: 'insufficient_balance' | 'low_balance_threshold';
      currentBalanceStroops: string;
      currentBalance: string;
      requiredStroops: string;
      required: string;
    };

export interface StatementLineItem {
  route: string;
  method: string;
  planId: string;
  calls: number;
  totalUnits: number;
  totalCostStroops: string;
  totalCost: string;
}

export interface MonthlyStatement {
  statementId: string;
  payer: string;
  /** Period in YYYY-MM format (UTC). */
  period: string;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  assetCode: string;
  openingBalance: string;
  totalTopUps: string;
  totalUsageCost: string;
  closingBalance: string;
  totalCalls: number;
  totalUnits: number;
  lineItems: StatementLineItem[];
  topUps: CreditTopUpRecord[];
  usageRecords: UsageRecord[];
}
