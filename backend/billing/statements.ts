/**
 * backend/billing/statements.ts
 *
 * Issue #1151: Monthly usage statement / invoice generation for metered x402 plans.
 */

import { config } from '../config';
import { fromStroops } from '../utils/amount';
import type { BillingStore } from './store';
import type { MonthlyStatement, StatementLineItem } from './types';

/**
 * Generate a monthly usage statement for a payer for a given UTC calendar month
 * (`month` is 1-indexed: 1 = January, 12 = December).
 */
export function generateMonthlyStatement(
  store: BillingStore,
  payer: string,
  year: number,
  month: number,
  assetCode: string = config.X402_ASSET_CODE
): MonthlyStatement {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error(`Invalid statement year: ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid statement month (must be 1–12): ${month}`);
  }

  const period = `${year}-${String(month).padStart(2, '0')}`;
  const periodStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0)).toISOString();
  const periodEnd = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0)).toISOString();

  const openingStroops =
    store.sumTopUpsBefore(payer, periodStart, assetCode) -
    store.sumUsageBefore(payer, periodStart, assetCode);

  const topUps = store.listTopUps(payer, { assetCode, from: periodStart, to: periodEnd });
  const usageRecords = store.listUsageRecords(payer, {
    assetCode,
    from: periodStart,
    to: periodEnd,
  });

  const totalTopUpsStroops = topUps.reduce((acc, t) => acc + BigInt(t.amountStroops), 0n);
  const totalUsageStroops = usageRecords.reduce((acc, u) => acc + BigInt(u.costStroops), 0n);
  const closingStroops = openingStroops + totalTopUpsStroops - totalUsageStroops;

  // Aggregate line items by (method, route, planId)
  const grouped = new Map<
    string,
    { route: string; method: string; planId: string; calls: number; totalUnits: number; totalCost: bigint }
  >();

  let totalUnits = 0;
  for (const rec of usageRecords) {
    totalUnits += rec.units;
    const key = `${rec.method}|${rec.route}|${rec.planId}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.calls += 1;
      existing.totalUnits += rec.units;
      existing.totalCost += BigInt(rec.costStroops);
    } else {
      grouped.set(key, {
        route: rec.route,
        method: rec.method,
        planId: rec.planId,
        calls: 1,
        totalUnits: rec.units,
        totalCost: BigInt(rec.costStroops),
      });
    }
  }

  const lineItems: StatementLineItem[] = Array.from(grouped.values())
    .sort((a, b) => (b.totalCost > a.totalCost ? 1 : b.totalCost < a.totalCost ? -1 : 0))
    .map((item) => ({
      route: item.route,
      method: item.method,
      planId: item.planId,
      calls: item.calls,
      totalUnits: item.totalUnits,
      totalCostStroops: item.totalCost.toString(),
      totalCost: fromStroops(item.totalCost),
    }));

  return {
    statementId: `stmt_${period}_${payer.slice(0, 8)}`,
    payer,
    period,
    periodStart,
    periodEnd,
    generatedAt: new Date().toISOString(),
    assetCode,
    openingBalance: fromStroops(openingStroops),
    totalTopUps: fromStroops(totalTopUpsStroops),
    totalUsageCost: fromStroops(totalUsageStroops),
    closingBalance: fromStroops(closingStroops),
    totalCalls: usageRecords.length,
    totalUnits,
    lineItems,
    topUps,
    usageRecords,
  };
}

/** Format a monthly statement's line items as CSV. */
export function formatStatementCsv(statement: MonthlyStatement): string {
  const header = 'period,payer,method,route,planId,calls,totalUnits,totalCost,assetCode';
  const escape = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = statement.lineItems.map((item) =>
    [
      statement.period,
      statement.payer,
      item.method,
      item.route,
      item.planId,
      String(item.calls),
      String(item.totalUnits),
      item.totalCost,
      statement.assetCode,
    ]
      .map(escape)
      .join(',')
  );
  return [header, ...rows].join('\n');
}
