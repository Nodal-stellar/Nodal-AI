/**
 * backend/x402/metered.ts
 *
 * Issue #1151: Usage-based metered x402 middleware.
 *
 * Allows a payer to top up prepaid credits once and make N API calls without
 * per-call on-chain settlement. Decrements credit atomically per request,
 * records metered usage, and returns a 402 Payment Required response with
 * top-up requirements when the payer's balance is insufficient.
 */

import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { toCaip2 } from '../network';
import { fromStroops, toStroops } from '../utils/amount';
import { createLogger } from '../utils/logger';
import {
  billingStore as defaultBillingStore,
  MeteredPlanSchema,
  type BillingStore,
  type MeteredPlan,
  type UsageRecord,
} from '../billing';

const log = createLogger('x402-metered');

export interface MeteredPaywallOptions {
  /** Metered plan definition (pricePerCall, assetCode, lowBalanceThreshold, suggestedTopUp). */
  plan: MeteredPlan;
  /** Seller receiving address for top-up 402 challenges. Defaults to config.AGENT_PUBLIC_KEY. */
  payTo?: string;
  /** Optional custom BillingStore (defaults to the singleton SQLite store). */
  store?: BillingStore;
  /** Extract payer identifier (Stellar G-address) from the incoming request. */
  resolvePayer?: (req: Request) => string | undefined;
  /** Compute billable units for this request (defaults to 1). */
  getUnits?: (req: Request) => number;
}

export interface MeteredRequest extends Request {
  meteredUsage?: UsageRecord;
  meteredPayer?: string;
  meteredBalance?: string;
}

function defaultResolvePayer(req: Request): string | undefined {
  const header =
    req.header('x-payer-address') ??
    req.header('x-nodal-payer') ??
    req.header('x-x402-payer');
  return header?.trim() || undefined;
}

/**
 * Express middleware that meters API calls against a payer's prepaid credit balance.
 *
 * - Sufficient balance → decrements credits, records usage, sets `X-Billing-*` headers, calls `next()`.
 * - Insufficient balance or missing payer → responds HTTP 402 with `PAYMENT-REQUIRED` top-up challenge.
 */
export function meteredPaywall(
  options: MeteredPaywallOptions
): (req: Request, res: Response, next: NextFunction) => void {
  const plan = MeteredPlanSchema.parse(options.plan);
  const store: BillingStore = options.store ?? defaultBillingStore;
  const assetCode = plan.assetCode ?? config.X402_ASSET_CODE;
  const payTo = options.payTo ?? config.AGENT_PUBLIC_KEY;
  const network = toCaip2(config.STELLAR_NETWORK);
  const resolvePayer = options.resolvePayer ?? defaultResolvePayer;
  const getUnits = options.getUnits ?? (() => 1);
  const suggestedTopUp =
    plan.suggestedTopUp ?? fromStroops(toStroops(plan.pricePerCall) * 100n);

  return (req: Request, res: Response, next: NextFunction): void => {
    const payer = resolvePayer(req);
    const route = `${req.baseUrl || ''}${req.path || req.url.split('?')[0] || '/'}`;
    const method = req.method.toUpperCase();

    if (!payer) {
      const requirement = {
        x402Version: 2,
        scheme: 'exact',
        network,
        payTo,
        asset: assetCode,
        amount: toStroops(suggestedTopUp).toString(),
        price: suggestedTopUp,
        description: `Prepaid credit top-up for metered plan "${plan.name}"`,
      };
      res.setHeader(
        'PAYMENT-REQUIRED',
        Buffer.from(JSON.stringify({ accepts: [requirement] })).toString('base64')
      );
      res.status(402).json({
        error: 'Payer address required for metered billing (set X-Payer-Address header)',
        code: 'PAYER_REQUIRED',
        planId: plan.id,
        suggestedTopUp,
        asset: assetCode,
        payTo,
        network,
      });
      return;
    }

    const units = getUnits(req);
    const debit = store.debitUsage({
      payer,
      route,
      method,
      planId: plan.id,
      pricePerCall: plan.pricePerCall,
      units,
      assetCode,
      lowBalanceThreshold: plan.lowBalanceThreshold,
    });

    if (!debit.ok) {
      const requirement = {
        x402Version: 2,
        scheme: 'exact',
        network,
        payTo,
        asset: assetCode,
        amount: toStroops(suggestedTopUp).toString(),
        price: suggestedTopUp,
        description: `Top up prepaid credits for plan "${plan.name}"`,
      };

      res.setHeader(
        'PAYMENT-REQUIRED',
        Buffer.from(JSON.stringify({ accepts: [requirement] })).toString('base64')
      );
      res.setHeader('X-Billing-Balance', debit.currentBalance);
      res.setHeader('X-Billing-Required', debit.required);
      res.setHeader('X-Billing-Plan', plan.id);

      log.info(
        { payer, route, currentBalance: debit.currentBalance, required: debit.required },
        'Metered request rejected with 402 low balance'
      );

      res.status(402).json({
        error: 'Insufficient prepaid credit balance',
        code: 'LOW_BALANCE',
        payer,
        planId: plan.id,
        currentBalance: debit.currentBalance,
        requiredAmount: debit.required,
        suggestedTopUp,
        asset: assetCode,
        payTo,
        network,
      });
      return;
    }

    const mReq = req as MeteredRequest;
    mReq.meteredUsage = debit.usageRecord;
    mReq.meteredPayer = payer;
    mReq.meteredBalance = debit.remainingBalance;

    res.setHeader('X-Billing-Plan', plan.id);
    res.setHeader('X-Billing-Units', String(units));
    res.setHeader('X-Billing-Cost', debit.usageRecord.cost);
    res.setHeader('X-Billing-Balance', debit.remainingBalance);
    if (debit.lowBalanceWarning) {
      res.setHeader('X-Billing-Low-Balance', 'true');
    }

    next();
  };
}
