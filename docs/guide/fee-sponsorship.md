# Fee sponsorship service

Lets end users' agents that hold only USDC transact by having Nodal pay the
network fee with a fee-bump transaction (the pattern x402 facilitators use).

```bash
SPONSOR_TOKENS="alice:<sha256 hex of alice's token>,bob:<sha256 hex of bob's token>"
SPONSOR_DAILY_BUDGET_STROOPS=1000000   # per user per UTC day (default 0.1 XLM)
SPONSOR_MAX_FEE_STROOPS=100000         # per transaction ceiling
SPONSOR_ALLOWED_OPS=payment,pathPaymentStrictSend,pathPaymentStrictReceive,changeTrust
SPONSOR_RATE_PER_MINUTE=10
```

With no `SPONSOR_TOKENS` the endpoint refuses everyone.

## Endpoint

`POST /sponsor/fee-bump` with `Authorization: Bearer <user token>` and
`{ "innerTxXdr": "<base64 XDR of a transaction already signed by its source>" }`
returns `{ txHash, ledger, fee }`. The fee is paid by the agent's account through
`FeeBumpTool`.

| Status | Meaning |
|---|---|
| 401 | missing or unknown token |
| 400 | not a valid transaction for this network |
| 403 | unsigned inner transaction, an operation type not on the allow-list, a fee above the ceiling, or the daily budget is used up |
| 429 | rate limit |

`GET /sponsor/stats` (admin token) lists sponsored and rejected counts and the fee
spent today for each user.

## How the budget is protected

The fee is estimated the way `FeeBumpTool` sets it, reserved from the user's daily
budget before submitting, and returned if the submission fails. Only the operation
types on the allow-list are sponsored, so the sponsor cannot be used to pay for
arbitrary contract calls.

## Limits

Counters are in memory and reset when the agent restarts. A sponsored transaction
still has to be valid on its own: the user's own account needs the reserve and the
USDC it moves.
