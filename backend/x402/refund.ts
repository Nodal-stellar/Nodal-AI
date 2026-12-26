/**
 * backend/x402/refund.ts
 *
 * Issue #1152: Refund API for x402 sellers.
 *
 * `refund(paymentId, amount?)`:
 * - Looks up the original settled x402 payment record.
 * - Enforces cumulative refund <= received amount (supports full & partial refunds; rejects over-refunds).
 * - Sends an on-chain refund payment back to the original payer.
 * - Persists the refund record linked to `paymentId` (so it appears in seller analytics).
 * - Dispatches an `x402.refund` webhook event.
 */

import { randomUUID } from 'crypto';
import { ValidationError } from '../errors';
import {
  getTotalRefundedStroops,
  getX402Payment,
  saveX402Refund,
  type X402RefundRecord,
} from '../persistence';
import { createAgentSigner, type Signer } from '../signer';
import { StellarPaymentTool } from '../tools/StellarPaymentTool';
import { fromStroops, tryToStroops } from '../utils/amount';
import { createLogger } from '../utils/logger';
import { dispatchWebhook } from '../webhook';

const log = createLogger('x402-refund');

export interface RefundPaymentExecutor {
  (params: {
    destination: string;
    amount: string;
    assetCode: string;
    assetIssuer?: string;
    memo: string;
  }): Promise<{ hash: string; ledger?: number }>;
}

export interface RefundOptions {
  /** Optional human-readable reason for the refund. */
  reason?: string;
  /** Optional custom Signer used when submitting the on-chain refund payment. */
  signer?: Signer;
  /** Optional payment executor override (useful for custom settlement or testing). */
  sendPayment?: RefundPaymentExecutor;
}

export interface X402RefundResult {
  refundId: string;
  paymentId: string;
  payer: string;
  amount: string;
  assetCode: string;
  assetIssuer?: string;
  txHash: string;
  ledger?: number;
  reason?: string;
  totalRefunded: string;
  remainingRefundable: string;
  createdAt: string;
}

/**
 * Refund a settled x402 payment in full (when `amount` is omitted) or partially.
 *
 * @throws {ValidationError} if the payment does not exist, was not settled,
 *   `amount` is invalid/non-positive, or the cumulative refunded amount would
 *   exceed the original received payment.
 */
export async function refund(
  paymentId: string,
  amount?: string,
  options: RefundOptions = {}
): Promise<X402RefundResult> {
  if (!paymentId || typeof paymentId !== 'string') {
    throw new ValidationError('paymentId is required');
  }

  const payment = getX402Payment(paymentId);
  if (!payment) {
    throw new ValidationError(`x402 payment not found: ${paymentId}`);
  }
  if (payment.status !== 'settled') {
    throw new ValidationError(
      `Cannot refund payment ${paymentId} with status "${payment.status}" (only settled payments can be refunded)`
    );
  }
  if (!payment.payer || payment.payer === 'unknown') {
    throw new ValidationError(`Cannot refund payment ${paymentId}: original payer address is unknown`);
  }

  const receivedStroops = BigInt(payment.amountStroops);
  const alreadyRefundedStroops = getTotalRefundedStroops(paymentId);
  const remainingStroops = receivedStroops - alreadyRefundedStroops;

  if (remainingStroops <= 0n) {
    throw new ValidationError(
      `Payment ${paymentId} has already been fully refunded (${fromStroops(receivedStroops)} ${payment.assetCode})`
    );
  }

  let refundStroops: bigint;
  if (amount === undefined) {
    refundStroops = remainingStroops;
  } else {
    const parsed = tryToStroops(amount);
    if (parsed === null || parsed <= 0n) {
      throw new ValidationError(`Invalid refund amount "${amount}": must be a positive Stellar decimal`);
    }
    refundStroops = parsed;
  }

  if (refundStroops > remainingStroops) {
    throw new ValidationError(
      `Over-refund rejected for payment ${paymentId}: requested ${fromStroops(refundStroops)} ${payment.assetCode}, ` +
        `but only ${fromStroops(remainingStroops)} ${payment.assetCode} remains refundable ` +
        `(received ${fromStroops(receivedStroops)}, already refunded ${fromStroops(alreadyRefundedStroops)})`
    );
  }

  const refundId = `ref_${randomUUID()}`;
  const refundAmount = fromStroops(refundStroops);
  // Keep memo <= 28 bytes for MEMO_TEXT
  const memo = `ref:${paymentId.slice(-20)}`;

  const sendPayment: RefundPaymentExecutor =
    options.sendPayment ??
    (async (params) => {
      const tool = new StellarPaymentTool(options.signer ?? createAgentSigner());
      return tool.execute({
        destination: params.destination,
        amount: params.amount,
        assetCode: params.assetCode,
        ...(params.assetIssuer ? { assetIssuer: params.assetIssuer } : {}),
        memoType: 'text',
        memo: params.memo,
      });
    });

  const txResult = await sendPayment({
    destination: payment.payer,
    amount: refundAmount,
    assetCode: payment.assetCode,
    assetIssuer: payment.assetIssuer,
    memo,
  });

  const createdAt = new Date().toISOString();
  const record: X402RefundRecord = {
    id: refundId,
    paymentId,
    payer: payment.payer,
    amount: refundAmount,
    amountStroops: refundStroops.toString(),
    assetCode: payment.assetCode,
    ...(payment.assetIssuer ? { assetIssuer: payment.assetIssuer } : {}),
    txHash: txResult.hash,
    ...(txResult.ledger !== undefined ? { ledger: txResult.ledger } : {}),
    ...(options.reason ? { reason: options.reason } : {}),
    createdAt,
  };

  saveX402Refund(record);

  const newTotalRefunded = alreadyRefundedStroops + refundStroops;
  const newRemaining = receivedStroops - newTotalRefunded;

  log.info(
    {
      refundId,
      paymentId,
      payer: payment.payer,
      amount: refundAmount,
      assetCode: payment.assetCode,
      txHash: txResult.hash,
    },
    'x402 refund completed'
  );

  // Fire-and-forget webhook notification
  void dispatchWebhook({
    event: 'x402.refund',
    refundId,
    paymentId,
    payer: payment.payer,
    amount: refundAmount,
    assetCode: payment.assetCode,
    txHash: txResult.hash,
    ...(options.reason ? { reason: options.reason } : {}),
    timestamp: createdAt,
  }).catch((err) => {
    log.warn(
      { refundId, error: err instanceof Error ? err.message : String(err) },
      'Failed to dispatch x402.refund webhook'
    );
  });

  return {
    refundId,
    paymentId,
    payer: payment.payer,
    amount: refundAmount,
    assetCode: payment.assetCode,
    ...(payment.assetIssuer ? { assetIssuer: payment.assetIssuer } : {}),
    txHash: txResult.hash,
    ...(txResult.ledger !== undefined ? { ledger: txResult.ledger } : {}),
    ...(options.reason ? { reason: options.reason } : {}),
    totalRefunded: fromStroops(newTotalRefunded),
    remainingRefundable: fromStroops(newRemaining),
    createdAt,
  };
}
