/**
 * backend/ap2/pay.ts
 *
 * Pay for a checkout authorized by AP2 mandates: verify, record in the audit
 * log, then run an ordinary `stellar_payment`, so the kill switch, destination
 * policy, approvals and spending limits still apply on top of the mandate.
 */

import type { AgentResult, AgentTask, PayFiAgent } from '../agent';
import { config } from '../config';
import { ErrorType, PolicyViolationError, ValidationError } from '../errors';
import { appendAuditEntry, loadAgentState, saveAgentState } from '../persistence';
import { assetKey } from '../spending_tracker';
import { stroopsToString } from '../utils/amount';
import { digest } from './jws';
import {
  verifyMandates,
  type MandatePresentation,
  type MandateTrust,
  type MandateUse,
} from './mandates';

/** One cent in stroops. USD settles 1:1 in USDC; no other currency is mapped. */
const STROOPS_PER_CENT = 100_000n;

/** Failures raised before anything is signed, which leave the mandate unused. */
const NOTHING_SENT: ReadonlySet<string> = new Set([
  ErrorType.ValidationError,
  ErrorType.PolicyViolation,
  ErrorType.AgentPaused,
  ErrorType.AgentShuttingDown,
]);

const usesKey = (id: string) => `ap2_uses:${id}`;

function loadUses(id: string): MandateUse[] {
  const raw = loadAgentState(usesKey(id));
  return raw ? (JSON.parse(raw) as MandateUse[]) : [];
}

function saveUses(id: string, uses: MandateUse[]): void {
  saveAgentState(usesKey(id), JSON.stringify(uses));
}

/**
 * Verify `presentation` and pay the merchant within it. Throws when the
 * mandates do not authorize the payment; otherwise returns the task result,
 * which may be `PENDING_APPROVAL`.
 */
export async function payWithMandate(
  agent: Pick<PayFiAgent, 'run'>,
  presentation: MandatePresentation,
  trust: MandateTrust
): Promise<AgentResult> {
  const verified = verifyMandates(presentation, trust, loadUses);
  const { mandate, destination, mode, openMandateId, needsApproval } = verified;
  const { amount: cents, currency } = mandate.payment_amount;

  if (currency !== 'USD' || config.X402_ASSET_CODE !== 'USDC') {
    throw new ValidationError(`AP2: no settlement asset for ${currency}`);
  }
  const amount = stroopsToString(BigInt(cents) * STROOPS_PER_CENT);

  // Claim the checkout and the open mandate's use before the first await, so
  // neither a replay nor a concurrent call can pay twice.
  const checkoutClaim = `checkout:${mandate.transaction_id}`;
  if (loadUses(checkoutClaim).length > 0) {
    throw new PolicyViolationError('AP2: this checkout has already been paid or is pending');
  }
  const claims = [checkoutClaim, ...(openMandateId ? [openMandateId] : [])];
  const use: MandateUse = { transactionId: mandate.transaction_id, amount: cents, at: Date.now() };
  for (const id of claims) saveUses(id, [...loadUses(id), use]);
  const release = () => {
    for (const id of claims) {
      const others = loadUses(id).filter((u) => u.transactionId !== use.transactionId);
      saveUses(id, others);
    }
  };

  const correlationId = `ap2:${mandate.transaction_id}`;
  try {
    // Not recordAuditDecision(), which swallows errors: a mandate that could
    // not be recorded must not be paid.
    appendAuditEntry({
      ts: new Date().toISOString(),
      eventType: 'mandate_verified',
      actor: `ap2:${mode}`,
      taskType: 'stellar_payment',
      correlationId,
      destination,
      asset: assetKey(config.X402_ASSET_CODE, config.X402_ASSET_ISSUER),
      amount,
      detail: JSON.stringify({
        mandateHash: digest(presentation.paymentMandate),
        ...(openMandateId ? { openMandateId } : {}),
        presentation,
      }),
    });
  } catch (err) {
    release();
    throw err;
  }

  const task: AgentTask = {
    type: 'stellar_payment',
    payload: {
      destination,
      amount,
      assetCode: config.X402_ASSET_CODE,
      assetIssuer: config.X402_ASSET_ISSUER,
    },
    correlationId,
    ...(needsApproval ? { requireApproval: true } : {}),
  };
  const result = await agent.run(task);

  // After an ambiguous failure the payment may still have landed, so the claim
  // stays and an operator reconciles it from the audit log.
  if (!result.success && result.errorType && NOTHING_SENT.has(result.errorType)) release();
  return result;
}
