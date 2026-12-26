/**
 * backend/x402/guards.ts
 *
 * Pluggable pre-payment guards for the x402 buyer client.
 *
 * After the client has chosen a payment requirement and passed the built-in
 * limits, it asks every guard whether this payment should go ahead. A guard
 * answers `allow`, or `hold` with a human-readable reason. A hold stops the
 * payment BEFORE anything is reserved or signed, and surfaces as an
 * {@link X402HoldError}; the agent turns that into a pending approval.
 *
 * Examples of guards: the service catalog (only pre-approved services pay
 * automatically) and the price-spike guard (a price far above the usual).
 */

/** What a guard is asked about: one payment the client is about to make. */
export interface X402PaymentContext {
  /** The full URL being fetched. */
  url: string;
  /** `scheme://host[:port]` of the URL. */
  origin: string;
  /** URL path without the query string. */
  path: string;
  /** Amount in the asset's smallest unit (7 decimals, "stroops"). */
  amountStroops: bigint;
  /** Recipient the requirement pays to. */
  payTo: string;
  /** Asset contract the requirement is paid in. */
  asset: string;
}

export type GuardDecision =
  | { action: 'allow' }
  | { action: 'hold'; reason: string; details?: Record<string, unknown> };

export interface X402Guard {
  /** Short stable name, shown in the hold reason. */
  readonly name: string;
  /** Decide about one payment. Must not throw for ordinary input. */
  evaluate(ctx: X402PaymentContext): GuardDecision | Promise<GuardDecision>;
  /** Called after a payment settled, so the guard can learn from it. */
  onSettled?(ctx: X402PaymentContext): void;
}

/** Thrown instead of paying when a guard holds the payment. */
export class X402HoldError extends Error {
  constructor(
    readonly guard: string,
    readonly reason: string,
    readonly context: X402PaymentContext,
    readonly details?: Record<string, unknown>,
    /** Set by the agent once the hold has been recorded as a pending approval. */
    public approvalId?: string
  ) {
    super(`x402 payment to ${context.origin} held by ${guard}: ${reason}`);
    this.name = 'X402HoldError';
    Object.setPrototypeOf(this, X402HoldError.prototype);
  }
}

/** Run guards in order; the first hold wins. */
export async function runGuards(
  guards: readonly X402Guard[],
  ctx: X402PaymentContext
): Promise<void> {
  for (const guard of guards) {
    const decision = await guard.evaluate(ctx);
    if (decision.action === 'hold') {
      throw new X402HoldError(guard.name, decision.reason, ctx, decision.details);
    }
  }
}

/**
 * One-shot permissions for payments an operator approved. Granted only when a
 * human approves the held request, and consumed by the next matching payment,
 * so an approval covers exactly one retry and never turns a guard off.
 */
export class HoldOverrides {
  private readonly granted = new Map<string, number>();

  private key(url: string): string {
    return url;
  }

  /** Allow the next payment for `url` to skip the guards. */
  grantOnce(url: string): void {
    const k = this.key(url);
    this.granted.set(k, (this.granted.get(k) ?? 0) + 1);
  }

  /** True (and used up) when an approval is waiting for `url`. */
  consume(url: string): boolean {
    const k = this.key(url);
    const n = this.granted.get(k) ?? 0;
    if (n <= 0) return false;
    if (n === 1) this.granted.delete(k);
    else this.granted.set(k, n - 1);
    return true;
  }
}

/** Shared by the agent (grants on approval) and every X402FetchClient (consumes). */
export const holdOverrides = new HoldOverrides();
