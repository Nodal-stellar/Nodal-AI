# x402 price-spike guard

`X402_MAX_PRICE` is a single global cap. A service that normally costs `0.001`
USDC could suddenly ask for `5` and still be under it. The price-spike guard
catches that: it remembers what each origin and route has recently charged and
**holds** a payment priced far above it.

## How it decides

- **What counts as usual.** For each origin and route (ids in the path are
  generalised, so `/items/123` and `/items/456` are one route) the guard keeps the
  last 20 prices of payments that **settled**, and takes their median.
- **When it acts.** Once a route has at least `X402_SPIKE_MIN_SAMPLES` recorded
  prices (default 3), a quote above `X402_SPIKE_MULTIPLIER` times the median
  (default 5) is held. A route with fewer prices is allowed: there is no "usual"
  yet.
- **What it never does.** A held or refused quote is not recorded, so a spike never
  becomes the new normal. Only settled payments teach the guard.

## What the approver sees

The hold becomes a pending `x402_fetch` approval (see `GET /approvals`) whose
reason includes the history, for example:

```text
price 5.0000000 is 5000x the usual 0.0010000 for https://api.example/v1/quote
(median of 8 recent payments; last 5: 0.0010000, 0.0010000, 0.0010000, 0.0010000, 0.0010000)
```

Approving it lets that one payment through (the next payment to that exact URL
skips the guards once); denying it drops the request. `fetchPaid()` throws an
`X402HoldError` carrying the `approvalId`.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `X402_SPIKE_MULTIPLIER` | `5` | Hold above this many times the median (whole numbers; fractions are rounded). |
| `X402_SPIKE_MIN_SAMPLES` | `3` | Prices needed before the guard acts. |

History is kept in the agent's state store, so it survives a restart (up to 500
routes, least recently used dropped first).
