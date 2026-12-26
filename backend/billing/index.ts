/**
 * backend/billing/index.ts
 *
 * Barrel exports for usage-based billing (#1151).
 */

import { BillingStore } from './store';

export { BillingStore, type DebitUsageInput } from './store';
export { generateMonthlyStatement, formatStatementCsv } from './statements';
export {
  MeteredPlanSchema,
  StellarDecimalSchema,
  type MeteredPlan,
  type PayerCreditAccount,
  type CreditTopUpRecord,
  type UsageRecord,
  type DebitUsageResult,
  type StatementLineItem,
  type MonthlyStatement,
} from './types';

/** Default singleton billing store backed by the agent's SQLite database. */
export const billingStore = new BillingStore();
