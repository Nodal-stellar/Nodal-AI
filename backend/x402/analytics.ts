/**
 * backend/x402/analytics.ts
 *
 * Issue #1153: Seller analytics aggregation and CSV export for x402 payments & refunds.
 *
 * All monetary totals are computed in exact BigInt stroops so numbers reconcile
 * exactly with on-chain settled payments and refunds.
 */

import { config } from '../config';
import {
  listX402Payments,
  listX402Refunds,
  type X402PaymentRecord,
  type X402RefundRecord,
} from '../persistence';
import { fromStroops } from '../utils/amount';

export interface SellerAnalyticsOptions {
  since?: string;
  until?: string;
  bucket?: 'day' | 'hour';
}

export interface SellerAnalyticsSummary {
  totalRevenue: string;
  totalRevenueStroops: string;
  totalRefunded: string;
  totalRefundedStroops: string;
  netRevenue: string;
  netRevenueStroops: string;
  settledCount: number;
  failedCount: number;
  refundCount: number;
  uniquePayers: number;
  assetCode: string;
}

export interface EarningsBucket {
  period: string;
  revenue: string;
  refunded: string;
  netRevenue: string;
  count: number;
  failedCount: number;
}

export interface RouteEarnings {
  route: string;
  method: string;
  revenue: string;
  refunded: string;
  netRevenue: string;
  count: number;
  failedCount: number;
}

export interface PayerSummary {
  payer: string;
  totalPaid: string;
  refunded: string;
  netPaid: string;
  count: number;
  lastPaymentAt: string;
}

export interface SellerAnalyticsReport {
  summary: SellerAnalyticsSummary;
  earningsOverTime: EarningsBucket[];
  topRoutes: RouteEarnings[];
  topPayers: PayerSummary[];
  failures: X402PaymentRecord[];
  refunds: X402RefundRecord[];
}

function toBucketKey(isoTimestamp: string, bucket: 'day' | 'hour'): string {
  // ISO string: YYYY-MM-DDTHH:mm:ss.sssZ
  return bucket === 'hour' ? `${isoTimestamp.slice(0, 13)}:00` : isoTimestamp.slice(0, 10);
}

/**
 * Aggregate settled payments, failures, and refunds into a seller analytics report.
 */
export function getSellerAnalytics(options: SellerAnalyticsOptions = {}): SellerAnalyticsReport {
  const bucket = options.bucket ?? 'day';
  const payments = listX402Payments({ since: options.since, until: options.until });
  const refunds = listX402Refunds({ since: options.since, until: options.until });

  // Index payments by id so refunds can be attributed to their original route
  const paymentById = new Map<string, X402PaymentRecord>();
  for (const p of payments) {
    paymentById.set(p.id, p);
  }

  let totalRevenueStroops = 0n;
  let totalRefundedStroops = 0n;
  let settledCount = 0;
  let failedCount = 0;

  const uniquePayers = new Set<string>();
  const failures: X402PaymentRecord[] = [];

  const buckets = new Map<
    string,
    { revenue: bigint; refunded: bigint; count: number; failedCount: number }
  >();
  const routes = new Map<
    string,
    { route: string; method: string; revenue: bigint; refunded: bigint; count: number; failedCount: number }
  >();
  const payers = new Map<
    string,
    { payer: string; paid: bigint; refunded: bigint; count: number; lastPaymentAt: string }
  >();

  let primaryAsset = config.X402_ASSET_CODE;

  for (const p of payments) {
    primaryAsset = p.assetCode || primaryAsset;
    const period = toBucketKey(p.createdAt, bucket);
    const bEntry = buckets.get(period) ?? { revenue: 0n, refunded: 0n, count: 0, failedCount: 0 };
    buckets.set(period, bEntry);

    const routeKey = `${p.method} ${p.route}`;
    const rEntry = routes.get(routeKey) ?? {
      route: p.route,
      method: p.method,
      revenue: 0n,
      refunded: 0n,
      count: 0,
      failedCount: 0,
    };
    routes.set(routeKey, rEntry);

    if (p.status === 'settled') {
      const amt = BigInt(p.amountStroops);
      totalRevenueStroops += amt;
      settledCount += 1;

      bEntry.revenue += amt;
      bEntry.count += 1;

      rEntry.revenue += amt;
      rEntry.count += 1;

      if (p.payer && p.payer !== 'unknown') {
        uniquePayers.add(p.payer);
      }

      const pEntry = payers.get(p.payer) ?? {
        payer: p.payer,
        paid: 0n,
        refunded: 0n,
        count: 0,
        lastPaymentAt: p.createdAt,
      };
      pEntry.paid += amt;
      pEntry.count += 1;
      if (p.createdAt > pEntry.lastPaymentAt) {
        pEntry.lastPaymentAt = p.createdAt;
      }
      payers.set(p.payer, pEntry);
    } else {
      failedCount += 1;
      bEntry.failedCount += 1;
      rEntry.failedCount += 1;
      failures.push(p);
    }
  }

  for (const ref of refunds) {
    const amt = BigInt(ref.amountStroops);
    totalRefundedStroops += amt;

    const period = toBucketKey(ref.createdAt, bucket);
    const bEntry = buckets.get(period) ?? { revenue: 0n, refunded: 0n, count: 0, failedCount: 0 };
    bEntry.refunded += amt;
    buckets.set(period, bEntry);

    const orig = paymentById.get(ref.paymentId);
    if (orig) {
      const routeKey = `${orig.method} ${orig.route}`;
      const rEntry = routes.get(routeKey);
      if (rEntry) {
        rEntry.refunded += amt;
      }
    }

    const pEntry = payers.get(ref.payer);
    if (pEntry) {
      pEntry.refunded += amt;
    }
  }

  const netRevenueStroops = totalRevenueStroops - totalRefundedStroops;

  const earningsOverTime: EarningsBucket[] = Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, v]) => ({
      period,
      revenue: fromStroops(v.revenue),
      refunded: fromStroops(v.refunded),
      netRevenue: fromStroops(v.revenue - v.refunded),
      count: v.count,
      failedCount: v.failedCount,
    }));

  const topRoutes: RouteEarnings[] = Array.from(routes.values())
    .sort((a, b) => (b.revenue > a.revenue ? 1 : b.revenue < a.revenue ? -1 : b.count - a.count))
    .map((r) => ({
      route: r.route,
      method: r.method,
      revenue: fromStroops(r.revenue),
      refunded: fromStroops(r.refunded),
      netRevenue: fromStroops(r.revenue - r.refunded),
      count: r.count,
      failedCount: r.failedCount,
    }));

  const topPayers: PayerSummary[] = Array.from(payers.values())
    .sort((a, b) => (b.paid > a.paid ? 1 : b.paid < a.paid ? -1 : b.count - a.count))
    .map((p) => ({
      payer: p.payer,
      totalPaid: fromStroops(p.paid),
      refunded: fromStroops(p.refunded),
      netPaid: fromStroops(p.paid - p.refunded),
      count: p.count,
      lastPaymentAt: p.lastPaymentAt,
    }));

  return {
    summary: {
      totalRevenue: fromStroops(totalRevenueStroops),
      totalRevenueStroops: totalRevenueStroops.toString(),
      totalRefunded: fromStroops(totalRefundedStroops),
      totalRefundedStroops: totalRefundedStroops.toString(),
      netRevenue: fromStroops(netRevenueStroops),
      netRevenueStroops: netRevenueStroops.toString(),
      settledCount,
      failedCount,
      refundCount: refunds.length,
      uniquePayers: uniquePayers.size,
      assetCode: primaryAsset,
    },
    earningsOverTime,
    topRoutes,
    topPayers,
    failures,
    refunds,
  };
}

function escapeCsvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Export all seller payments and refunds in the selected range as RFC-4180 CSV.
 */
export function sellerAnalyticsToCsv(options: { since?: string; until?: string } = {}): string {
  const payments = listX402Payments({ since: options.since, until: options.until });
  const refunds = listX402Refunds({ since: options.since, until: options.until });

  const header = [
    'type',
    'id',
    'timestamp',
    'route',
    'method',
    'payer',
    'amount',
    'assetCode',
    'status',
    'txHash',
    'originalPaymentId',
    'errorOrReason',
  ].join(',');

  const paymentRows = payments.map((p) =>
    [
      'payment',
      p.id,
      p.createdAt,
      p.route,
      p.method,
      p.payer,
      p.amount,
      p.assetCode,
      p.status,
      p.txHash ?? '',
      '',
      p.error ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const refundRows = refunds.map((r) =>
    [
      'refund',
      r.id,
      r.createdAt,
      '',
      '',
      r.payer,
      `-${r.amount}`,
      r.assetCode,
      'refunded',
      r.txHash,
      r.paymentId,
      r.reason ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [header, ...paymentRows, ...refundRows].join('\n');
}
