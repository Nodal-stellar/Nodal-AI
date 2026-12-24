---
description: "How AP2 payment mandates map to Nodal tasks, approvals and the audit log."
---

# AP2 mandates

**Status:** prototype in `backend/ap2/`, written against
[AP2 v0.2](https://github.com/google-agentic-commerce/AP2/blob/main/docs/ap2/specification.md).

AP2 lets a user sign what an agent may buy. Nodal verifies those signatures, then
pays through its normal `stellar_payment` task. A mandate can only narrow what
the agent may do: the kill switch, destination policy, approval thresholds and
spending limits still apply.

## Terms

Earlier AP2 drafts had Intent and Cart Mandates. Version 0.2 replaced them:

| Earlier draft | v0.2 | Signed by |
|---|---|---|
| Intent Mandate | Open Payment Mandate and Open Checkout Mandate | User |
| Cart Mandate | Checkout JWT | Merchant |
| Payment Mandate | Closed Payment Mandate | User, or the agent key named in the open mandate |

## Mapping

| AP2 | Nodal |
|---|---|
| Closed Payment Mandate | One `stellar_payment` task |
| `payment_amount` (cents, USD) | `amount` in USDC, at 1:1 |
| `transaction_id` | Single-use claim, and `correlationId` `ap2:<transaction_id>` |
| Checkout `stellar_address` (Nodal extension) | `destination`. It is signed by the merchant, so the agent cannot choose it |
| User signs the closed mandate (direct mode) | The user approved this payment. Operator thresholds can still hold it |
| Agent signs under an open mandate (autonomous mode) | Runs without a person if every constraint passes |
| `checkout.line_items` and other checkout constraints | Cannot be evaluated here, so the task gets `requireApproval` |
| Unknown payment constraint | Rejected |
| `payment.agent_recurrence`, `payment.budget` | Counted per open mandate in agent state |
| Dispute evidence | `mandate_verified` entry in the hash-chained audit log |

## Flow

`payWithMandate(agent, presentation, trust)`:

1. Verifies each signature with a key the operator configured, or with the open
   mandate's `cnf` key for an agent-signed payment.
2. Checks expiry, then that the mandate and checkout agree on hash, merchant and
   amount, then every constraint.
3. Claims the checkout so that it cannot be paid twice.
4. Writes the signed tokens to the audit log. If that fails, nothing is paid.
5. Runs the payment task.

If a payment fails before anything is sent, such as on a policy violation, the
claim is released. After a timeout or unknown error it stays, because the payment
may have landed. Find it in the audit log by `correlationId` and reconcile it.
A denied or expired approval also leaves the checkout claimed.

```ts
import { PayFiAgent, payWithMandate } from 'nodal-ai';

const result = await payWithMandate(
  new PayFiAgent(),
  { paymentMandate, checkoutJwt },
  {
    users: { 'user-key-1': userJwk },
    merchants: { merchant_1: { 'merchant-key-1': merchantJwk } },
  }
);
```

## Limits of the prototype

- **Plain JWS, not SD-JWT.** Selective disclosure and delegation chains are not
  supported, so tokens from the AP2 SDK need an adapter. This is the first gap to
  close before interoperating.
- **Keys are configured by hand.** There is no issuer discovery or revocation.
- **`exp` is required**, although AP2 makes it optional.
- **`payment.budget.max` is read as cents.** The schema does not state a unit and
  an example uses decimals. Cents is the smaller reading, so it cannot overspend.
- **No receipts.** AP2 payment receipts are not issued.
- **One process.** Claims are not locked across agents sharing a database.
- **Personal data.** Audit entries hold complete mandates and cannot be edited.
  Production use needs a retention decision.
