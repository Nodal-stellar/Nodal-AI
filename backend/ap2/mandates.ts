/**
 * backend/ap2/mandates.ts
 *
 * Prototype verifier for AP2 v0.2 payment mandates. See docs/design/ap2.md for
 * the mapping to Nodal tasks and for what the prototype leaves out.
 */

import { z } from 'zod';
import { PolicyViolationError, ValidationError } from '../errors';
import { digest, verifyJws, type Jwk } from './jws';

const CLOCK_SKEW_SECONDS = 60;
const DAY_MS = 86_400_000;

// ─── Schemas ──────────────────────────────────────────────────────────────────

const MerchantSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  website: z.string().optional(),
});

/** Integer minor units, e.g. `{ amount: 1250, currency: 'USD' }` is $12.50. */
const AmountSchema = z.object({
  amount: z.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

const InstrumentSchema = z.object({ id: z.string().min(1), type: z.string().min(1) });

const validity = {
  iat: z.number().int(),
  /** Optional in AP2, required here: an authorization to pay must end. */
  exp: z.number().int(),
};

/** Minimum days between two uses of a recurring mandate. */
const FREQUENCY_DAYS = {
  ON_DEMAND: 0,
  DAILY: 1,
  WEEKLY: 7,
  BIWEEKLY: 14,
  MONTHLY: 28,
  QUARTERLY: 89,
  ANNUALLY: 365,
} as const;

/** Strict: an unknown constraint must reject the mandate, never be skipped. */
const PaymentConstraintSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('payment.amount_range'),
    currency: z.string(),
    max: z.number().int(),
    min: z.number().int().optional(),
  }),
  z.strictObject({
    type: z.literal('payment.allowed_payees'),
    allowed: z.array(MerchantSchema),
  }),
  z.strictObject({
    type: z.literal('payment.allowed_payment_instruments'),
    allowed: z.array(InstrumentSchema),
  }),
  z.strictObject({
    type: z.literal('payment.reference'),
    conditional_transaction_id: z.string().min(1),
  }),
  z.strictObject({
    type: z.literal('payment.execution_date'),
    not_before: z.string().datetime({ offset: true }).optional(),
    not_after: z.string().datetime({ offset: true }).optional(),
  }),
  z.strictObject({
    type: z.literal('payment.agent_recurrence'),
    frequency: z.enum([
      'ON_DEMAND',
      'DAILY',
      'WEEKLY',
      'BIWEEKLY',
      'MONTHLY',
      'QUARTERLY',
      'ANNUALLY',
    ]),
    max_occurrences: z.number().int().positive().optional(),
  }),
  z.strictObject({
    type: z.literal('payment.budget'),
    max: z.number().positive(),
    currency: z.string(),
  }),
]);

const OpenPaymentMandateSchema = z.object({
  vct: z.literal('mandate.payment.open.1'),
  constraints: z.array(PaymentConstraintSchema),
  cnf: z.object({ jwk: z.record(z.string(), z.unknown()) }),
  ...validity,
});

const OpenCheckoutMandateSchema = z.object({
  vct: z.literal('mandate.checkout.open.1'),
  constraints: z.array(z.looseObject({ type: z.string() })),
  ...validity,
});

const PaymentMandateSchema = z.object({
  vct: z.literal('mandate.payment.1'),
  transaction_id: z.string().min(1),
  payee: MerchantSchema,
  payment_amount: AmountSchema,
  payment_instrument: InstrumentSchema,
  ...validity,
});

/** Merchant-signed checkout. `stellar_address` is a Nodal extension. */
const CheckoutSchema = z.object({
  merchant: MerchantSchema,
  total: AmountSchema,
  stellar_address: z.string().min(1),
  ...validity,
});

export type PaymentMandate = z.infer<typeof PaymentMandateSchema>;

// ─── Input and output ─────────────────────────────────────────────────────────

/** The signed tokens presented for one payment, each a compact JWS. */
export interface MandatePresentation {
  /** Closed Payment Mandate, signed by the user or by the delegated agent key. */
  paymentMandate: string;
  /** Checkout signed by the merchant; the closed mandate commits to its hash. */
  checkoutJwt: string;
  /** Open Payment Mandate signed by the user. Present means autonomous mode. */
  openPaymentMandate?: string;
  /** Open Checkout Mandate named by a `payment.reference` constraint. */
  openCheckoutMandate?: string;
}

/** Keys the operator trusts, by JWS `kid`. */
export interface MandateTrust {
  users: Record<string, Jwk>;
  /** Keyed by merchant id first: a merchant's key only speaks for that merchant. */
  merchants: Record<string, Record<string, Jwk>>;
}

/** An earlier payment made under the same open mandate. */
export interface MandateUse {
  transactionId: string;
  amount: number;
  at: number;
}

export interface VerifiedMandate {
  mode: 'direct' | 'autonomous';
  mandate: PaymentMandate;
  destination: string;
  /** Digest of the open mandate, under which its uses are counted. */
  openMandateId?: string;
  /** A constraint could not be checked by machine, so a person must decide. */
  needsApproval: boolean;
}

// ─── Verification ─────────────────────────────────────────────────────────────

/** Own-property lookup, so a `kid` such as "constructor" finds nothing. */
function lookup<T>(map: Record<string, T>, key: string | undefined): T | undefined {
  return key !== undefined && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

function parse<T>(schema: z.ZodType<T>, payload: unknown, label: string): T {
  const result = schema.safeParse(payload);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new ValidationError(
    `AP2: invalid ${label} at "${issue?.path.join('.') ?? ''}": ${issue?.message ?? 'malformed'}`,
    result.error
  );
}

function assertCurrent(token: { iat: number; exp: number }, label: string, now: number): void {
  const seconds = now / 1000;
  if (token.iat > seconds + CLOCK_SKEW_SECONDS) {
    throw new PolicyViolationError(`AP2: ${label} is not valid yet`);
  }
  if (token.exp <= seconds) throw new PolicyViolationError(`AP2: ${label} has expired`);
}

function requireConstraint(ok: boolean, type: string): void {
  if (!ok) throw new PolicyViolationError(`AP2: payment violates constraint ${type}`);
}

function checkPaymentConstraints(
  constraints: z.infer<typeof PaymentConstraintSchema>[],
  mandate: PaymentMandate,
  openCheckoutMandate: string | undefined,
  uses: MandateUse[],
  now: number
): void {
  const { amount, currency } = mandate.payment_amount;
  const instrument = mandate.payment_instrument;

  // Without a recurrence constraint an open mandate authorizes one payment.
  if (uses.length > 0 && !constraints.some((c) => c.type === 'payment.agent_recurrence')) {
    throw new PolicyViolationError('AP2: open payment mandate has already been used');
  }

  const satisfied = (c: z.infer<typeof PaymentConstraintSchema>): boolean => {
    switch (c.type) {
      case 'payment.amount_range':
        return currency === c.currency && amount <= c.max && amount >= (c.min ?? 0);
      case 'payment.allowed_payees':
        return c.allowed.some((m) => m.id === mandate.payee.id);
      case 'payment.allowed_payment_instruments':
        return c.allowed.some((i) => i.id === instrument.id && i.type === instrument.type);
      case 'payment.reference':
        return (
          openCheckoutMandate !== undefined &&
          digest(openCheckoutMandate) === c.conditional_transaction_id
        );
      case 'payment.execution_date':
        return (
          (!c.not_before || now >= Date.parse(c.not_before)) &&
          (!c.not_after || now <= Date.parse(c.not_after))
        );
      case 'payment.agent_recurrence': {
        if (uses.length >= (c.max_occurrences ?? Infinity)) return false;
        const last = Math.max(0, ...uses.map((u) => u.at));
        return now - last >= FREQUENCY_DAYS[c.frequency] * DAY_MS;
      }
      case 'payment.budget': {
        const spent = uses.reduce((sum, u) => sum + u.amount, 0);
        return currency === c.currency && spent + amount <= c.max;
      }
    }
  };

  for (const c of constraints) requireConstraint(satisfied(c), c.type);
}

/** Returns true when every checkout constraint could be checked by machine. */
function checkCheckoutConstraints(
  constraints: Array<{ type: string; allowed?: unknown }>,
  merchantId: string
): boolean {
  let complete = true;
  for (const c of constraints) {
    if (c.type === 'checkout.allowed_merchants') {
      const allowed = parse(z.array(MerchantSchema), c.allowed, c.type);
      requireConstraint(
        allowed.some((m) => m.id === merchantId),
        c.type
      );
    } else {
      // e.g. checkout.line_items, which needs a product catalogue to evaluate.
      complete = false;
    }
  }
  return complete;
}

/**
 * Verify every signature and constraint of a presentation. Nothing is signed or
 * stored here; throws UnauthorizedError, ValidationError or
 * PolicyViolationError when the payment is not authorized.
 *
 * @param usesOf - Earlier payments made under the given open mandate.
 */
export function verifyMandates(
  presentation: MandatePresentation,
  trust: MandateTrust,
  usesOf: (openMandateId: string) => MandateUse[],
  now: number = Date.now()
): VerifiedMandate {
  const { paymentMandate, checkoutJwt, openPaymentMandate, openCheckoutMandate } = presentation;
  const userKey = (kid: string | undefined) => lookup(trust.users, kid);

  const open = openPaymentMandate
    ? parse(
        OpenPaymentMandateSchema,
        verifyJws(openPaymentMandate, 'open payment mandate', userKey),
        'open payment mandate'
      )
    : undefined;
  if (open) assertCurrent(open, 'open payment mandate', now);

  // Direct: the user signed this exact payment. Autonomous: the key the user
  // delegated to in `cnf` signed it.
  const mandate = parse(
    PaymentMandateSchema,
    verifyJws(paymentMandate, 'payment mandate', open ? () => open.cnf.jwk as Jwk : userKey),
    'payment mandate'
  );
  assertCurrent(mandate, 'payment mandate', now);

  const merchantKeys = lookup(trust.merchants, mandate.payee.id) ?? {};
  const checkout = parse(
    CheckoutSchema,
    verifyJws(checkoutJwt, 'checkout', (kid) => lookup(merchantKeys, kid)),
    'checkout'
  );
  assertCurrent(checkout, 'checkout', now);

  if (
    mandate.transaction_id !== digest(checkoutJwt) ||
    checkout.merchant.id !== mandate.payee.id ||
    checkout.total.amount !== mandate.payment_amount.amount ||
    checkout.total.currency !== mandate.payment_amount.currency
  ) {
    throw new PolicyViolationError('AP2: payment mandate does not match the checkout');
  }

  const base = { mandate, destination: checkout.stellar_address };
  if (!open || !openPaymentMandate) return { ...base, mode: 'direct', needsApproval: false };

  const openMandateId = digest(openPaymentMandate);
  const uses = usesOf(openMandateId);
  checkPaymentConstraints(open.constraints, mandate, openCheckoutMandate, uses, now);

  let needsApproval = false;
  if (openCheckoutMandate) {
    const openCheckout = parse(
      OpenCheckoutMandateSchema,
      verifyJws(openCheckoutMandate, 'open checkout mandate', userKey),
      'open checkout mandate'
    );
    assertCurrent(openCheckout, 'open checkout mandate', now);
    needsApproval = !checkCheckoutConstraints(openCheckout.constraints, mandate.payee.id);
  }

  return { ...base, mode: 'autonomous', openMandateId, needsApproval };
}
