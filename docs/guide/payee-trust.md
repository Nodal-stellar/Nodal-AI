# Payee trust checks

An agent paying an address for the first time is the riskiest moment. Allow and
deny lists exist, but nothing sits between "always allowed" and "never allowed".
Payee trust fills that gap: it **holds a first payment to a new payee for human
approval** and tells the approver why.

## What is held

| Situation | Result |
|---|---|
| First payment to a destination, above `PAYEE_TRUST_THRESHOLD` | Held |
| Destination is on the flag list (any amount, any history) | Held |
| Destination the agent has paid before | Passes |
| First payment at or below the threshold | Passes (and the payee becomes known) |

A payee becomes "known" once a payment to it **succeeds**. A held or denied
payment does not make it known.

The check covers `stellar_payment`, `multisig_payment`, `path_payment`,
`batch_payment` (each destination on its own) and `x402_respond`.

## The reason in the approval

A held task appears in `GET /approvals` with a `reasons` list, and the result of
the held task says the same:

```text
first payment to GD3F...; amount 250 is above 10; account is 2 day(s) old (under 7); no home domain
```

The extra facts help the approver decide:

- whether the account exists, and how old it is (first operation on Horizon);
- its home domain, if any;
- whether it is on the flag list.

## Settings

Opt-in: nothing is checked until `PAYEE_TRUST_THRESHOLD` is set.

| Variable | Meaning |
|---|---|
| `PAYEE_TRUST_THRESHOLD` | Hold a first payment to a new payee above this amount (asset units). |
| `PAYEE_MIN_ACCOUNT_AGE_DAYS` | Optional. Mark accounts younger than this in the reason. |
| `PAYEE_REQUIRE_HOME_DOMAIN` | Optional (`true`). Say so when a new payee has no home domain. |
| `PAYEE_FLAG_LIST_FILE` | Optional. File with one flagged G-address per line (`#` starts a comment). |
| `PAYEE_FLAG_LIST_URL` | Optional. HTTPS URL returning the same format; cached for 15 minutes. |

Age, home domain and the new-payee facts only add detail to a hold; they never hold
a payee that was already paid. A failed lookup never blocks a payment: it just
leaves out that fact.

History (first and last payment, payment count) is kept in the agent's state store
for up to 5000 payees.

## Limits

The amount is compared as a number, without converting between assets, so choose a
threshold that is small in every asset you use. Fiat-denominated limits are a
separate feature.
