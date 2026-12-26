# Upgrading from 0.2.0

Version 1.0.0 contains breaking changes for deployments and integrations built on 0.2.0. Work through each section below before upgrading. The full list of changes is in the [CHANGELOG](https://github.com/Nodal-stellar/Nodal-AI/blob/main/CHANGELOG.md).

| Change | Who is affected |
| --- | --- |
| [Node.js 22 required](#node-js-22-required) | Everyone |
| [Spending-tracker API](#spending-tracker-api-reserve-commit-release-per-asset) | Custom tools and code that call `spendingTracker` or `Storage` directly |
| [Webhook signature format](#webhook-signatures-are-timestamped) | Webhook receivers |
| [`inflation` task removed](#inflation-task-removed) | Callers that send `inflation` tasks |
| [New required tokens on mainnet](#new-required-tokens-on-mainnet) | Mainnet deployments |

## Node.js 22 required

`package.json` now declares `"engines": { "node": ">=22.0.0" }`.

**Migration:** upgrade the runtime, then reinstall dependencies.

```bash
node --version   # must print v22.x or newer
rm -rf node_modules
npm ci
npm run doctor   # checks the toolchain and optional env keys
```

For Docker images, change the base image:

```dockerfile
# Before
FROM node:20-slim
# After
FROM node:22-slim
```

## Spending-tracker API: reserve / commit / release, per asset

In 0.2.0 a spend was recorded before the transaction was submitted, against a single global limit. A failed submission still used up the limit. The tracker now reserves the amount first. The reservation is committed after the network confirms the transaction, or released when submission fails. Limits apply to each asset separately.

**Migration for custom tools:** replace record-before-submit with a reservation.

```typescript
// Before (0.2.0)
spendingTracker.record(amount);
await submit(tx);

// After (1.0.0)
import { assetKey, spendingTracker } from "./backend/spending_tracker";

const key = assetKey("USDC", USDC_ISSUER); // or assetKey("XLM")
const reservationId = spendingTracker.reserve(amount, key); // throws if over the limit
try {
  await submit(tx);
  spendingTracker.commit(reservationId);
} catch (err) {
  spendingTracker.release(reservationId);
  throw err;
}
```

**Migration for custom `Storage` backends:** `reserveSpending` takes an options object with BigInt stroop amounts. The positional `(amount, limit, sinceMs, now)` form still compiles, but it always uses the `USDC` asset key.

```typescript
// Before
await storage.reserveSpending(12.5, 100, sinceMs);

// After
await storage.reserveSpending({
  assetKey: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  amountStroops: 125_000_000n,   // 12.5 × 10^7
  limitStroops: 1_000_000_000n,  // 100 × 10^7
  sinceMs,
});
```

**Migration for configuration:** `AGENT_SPENDING_LIMIT` still works as the global limit. To limit each asset separately, add `SPENDING_LIMITS`:

```bash
# Before
AGENT_SPENDING_LIMIT=1000

# After (optional per-asset limits)
AGENT_SPENDING_LIMIT=1000
SPENDING_LIMITS=XLM:1000,USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN:500
SPENDING_LIMITS_ALLOW_UNKNOWN=false   # deny assets not listed (default)
```

## Webhook signatures are timestamped

`X-Nodal-Signature` used to be `hex(HMAC-SHA256(WEBHOOK_SECRET, body))`. It is now computed over `${timestamp}.${body}`, where `timestamp` is sent in the new `X-Nodal-Timestamp` header (Unix seconds). Each delivery also carries `X-Nodal-Delivery-Id` for deduplication.

**Migration:** pass the timestamp header to `verifyWebhookSignature` and verify the raw body.

```typescript
// Before (0.2.0)
const ok = verifyWebhookSignature(rawBody, req.header("X-Nodal-Signature") ?? "", secret);

// After (1.0.0)
const ok = verifyWebhookSignature(rawBody, req.header("X-Nodal-Signature") ?? "", secret, {
  timestamp: req.header("X-Nodal-Timestamp"),
  toleranceSec: 300,
});
```

Receivers that verify signatures without the SDK must change their HMAC input:

```javascript
// Before
const expected = hmacSha256Hex(secret, rawBody);
// After
const expected = hmacSha256Hex(secret, `${req.headers["x-nodal-timestamp"]}.${rawBody}`);
```

If you cannot update every receiver before upgrading the agent, set `WEBHOOK_LEGACY_SIGNATURE=true` for one release to keep body-only signatures. The flag is deprecated and gives no replay protection.

```bash
WEBHOOK_LEGACY_SIGNATURE=true   # temporary only; remove once receivers are updated
```

## `inflation` task removed

The `inflation` task type and `InflationTool` were removed (#874). Inflation has had no economic effect on Stellar since Protocol 12. A task with `type: 'inflation'` now throws `Unknown task type: inflation`.

**Migration:** delete the task from your code, plans and triggers. Nothing replaces it.

```typescript
// Before
await agent.run({ type: "inflation", payload: {} });

// After: remove the call
```

## New required tokens on mainnet

With `STELLAR_NETWORK=mainnet` the agent now refuses to start unless the HTTP API is authenticated. Using `WEBHOOK_SECRET` as the API token still works but is deprecated.

| Setting | Required when |
| --- | --- |
| `ADMIN_API_TOKEN` | Always on mainnet |
| `MCP_API_TOKEN` | `MCP_ALLOW_PAYMENTS=true` with `MCP_TRANSPORT=http` (any network) |

**Migration:** generate the tokens and add them to the environment before you restart.

```bash
# Before (mainnet .env)
STELLAR_NETWORK=mainnet

# After
STELLAR_NETWORK=mainnet
ADMIN_API_TOKEN=$(openssl rand -hex 32)
MCP_API_TOKEN=$(openssl rand -hex 32)   # only if MCP payments run over HTTP
```

Clients of `/status`, `/spending` and `/metrics` must then send `Authorization: Bearer <ADMIN_API_TOKEN>`. MCP HTTP clients must send `Authorization: Bearer <MCP_API_TOKEN>`.
