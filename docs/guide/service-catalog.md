# Service catalog

Approve an x402 service once, and let the agent use it freely within limits.
Everything else is held for approval.

## How it works

A catalog entry says: *this origin, these routes, at most this price per call,
this many calls a day (and optionally this much money a day)*.

| Field | Meaning |
|---|---|
| `origin` | Exact origin of the service, for example `https://api.weather.example`. |
| `routes` | Path prefixes covered. `/v1/*` covers everything under `/v1/`; the default `/*` covers the whole origin. |
| `maxPrice` | Highest price per call, in asset units (for example `0.002`). |
| `dailyCap` | Calls allowed per UTC day. |
| `dailyBudget` | Optional ceiling on total spend per UTC day. |
| `category` | A label for your own bookkeeping. |
| `enabled` | Switch an entry off without deleting it. |

When the agent receives a `402`, it checks the catalog before it signs anything:

- **Match within limits:** the payment goes ahead automatically.
- **No match, a disabled entry, a price above `maxPrice`, or a daily cap or
  budget used up:** the payment is **held**. `fetchPaid()` throws an
  `X402HoldError` that names the guard and the reason and carries an
  `approvalId`; the same hold appears in `GET /approvals` as an `x402_fetch`
  task. Approving it lets that one payment through (the next payment to that
  URL skips the guards once); denying it drops it.

The catalog is **opt-in**. While it has no entries nothing is held, so existing
deployments behave as before. As soon as the first entry exists, every x402
payment must match an entry.

Usage counters reset each UTC day and, with the catalog itself, are saved in the
agent's state store so they survive a restart.

## Managing the catalog

Bearer-authenticated HTTP API (same token as `/approvals`):

```bash
# add a service
curl -X POST "$AGENT_URL/catalog" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"origin":"https://api.weather.example","routes":["/v1/*"],"maxPrice":"0.002","dailyCap":500}'

curl "$AGENT_URL/catalog" -H "Authorization: Bearer $TOKEN"                       # list, with today's usage
curl -X PATCH "$AGENT_URL/catalog/$ID" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"enabled":false}'
curl -X DELETE "$AGENT_URL/catalog/$ID" -H "Authorization: Bearer $TOKEN"
```

The dashboard has a **Service catalog** card with the same list, add, disable
and remove actions.

## Guards

The catalog is one of the x402 *guards* (`backend/x402/guards.ts`): small checks
that run after the built-in limits (`X402_MAX_PRICE`, spending limits, allowed
assets and destinations) and before the agent reserves funds or signs. Guards
can only hold a payment, never widen what the built-in limits allow.
