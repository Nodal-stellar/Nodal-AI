---
description: SEP-31 cross-border payments, x402 v2, MPP Charge and MPP Session reference.
---

# Payments Protocols

## Cross-border payments (SEP-31)

The `cross_border_payment` task sends a payment through a SEP-31 Receiving Anchor, with the agent acting as the Sending Anchor ([`backend/tools/CrossBorderPaymentTool.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/backend/tools/CrossBorderPaymentTool.ts)):

1. **SEP-1:** read the anchor's `stellar.toml` (`DIRECT_PAYMENT_SERVER`, `KYC_SERVER`, `ANCHOR_QUOTE_SERVER`, `WEB_AUTH_ENDPOINT`).
2. **SEP-10:** authenticate the agent account, unless a `jwt` is supplied.
3. **SEP-31 `GET /info`:** check that the anchor receives `assetCode`, the amount is within `min_amount`/`max_amount`, and whether a quote is required. Pick the funding method and SEP-12 customer types (explicit values are required when the anchor offers several).
4. **SEP-12:** for each party given as `kyc`, the fields are validated locally against SEP-9 formats. Examples: ISO 3166-1 alpha-3 country codes, E.164 phone numbers, `YYYY-MM-DD` dates in the past, valid email and IP addresses. Unknown field names are rejected. The tool then reads the anchor's requirements with `GET /customer` and fails with `KycValidationError` (listing `missingFields` / `invalidFields`) before anything is submitted. Valid fields are registered with `PUT /customer`. A party given as `customerId` skips this step.
5. **SEP-38:** when `destinationAsset` is set (e.g. `iso4217:BRL`), request a firm quote (`context: "sep31"`) and attach it.
6. **SEP-31 `POST /transactions`:** create the transaction, then poll `GET /transactions/:id` until the anchor reports `pending_sender` with its Stellar account and memo.
7. **Payment:** pay the anchor's account with `StellarPaymentTool`, using the anchor-provided memo (`id`, `text`, or base64 `hash`).

Writes (`PUT /customer`, `POST /quote`, `POST /transactions`) are never retried, so a network retry cannot create a duplicate transaction. The task is value-moving: `AGENT_SPENDING_LIMIT` is enforced on `amount`, and the kill switch halts it.

```typescript
await agent.run({
  type: "cross_border_payment",
  payload: {
    anchorDomain: "anchor.example.com",
    amount: "100",
    assetCode: "USDC",
    assetIssuer: "G...",
    destinationAsset: "iso4217:BRL",
    sender: { kyc: { first_name: "Ada", last_name: "Lovelace", email_address: "ada@example.com" } },
    receiver: { kyc: { first_name: "Grace", last_name: "Hopper", bank_account_number: "123456789", bank_number: "021000021" } },
  },
});
```

`tests/e2e/cross_border_payment.test.ts` runs the full flow against the SDF test anchor (`RUN_E2E=true`). It skips with the reason when the anchor's SEP-31 `/info` does not currently list the asset.

## x402 v2 Interoperability

Nodal AI supports both the official x402 v2 protocol and the legacy JSON-based flow via the `X402_USE_LEGACY` environment variable.

### Enabling x402 v2 (default)

x402 v2 uses the official @x402/stellar package with SEP-41 token transfers, exact scheme, and optional facilitator support:

```bash
# Default: v2 enabled (X402_USE_LEGACY=0 or unset)
X402_FACILITATOR_URL=https://facilitator.example.com  # Optional
```

**Buyer (client) usage**:
```typescript
import { X402PaymentTool } from './backend/tools/X402PaymentTool';

const tool = new X402PaymentTool();
// v2 challenges include x402Version or accepts with exact scheme
const proof = await tool.respond({
  resource: 'https://api.example.com/data',
  amount: '1.5',
  assetCode: 'USDC',
  assetIssuer: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
  payTo: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  nonce: '550e8400-e29b-41d4-a716-446655440000',
  expiresAt: '2024-12-31T23:59:59Z',
  x402Version: '2.0',  // v2 indicator
  network: 'stellar:testnet',
});
```

**Seller (server) usage** (Express.js):
```typescript
import express from 'express';
import { createX402Middleware } from './backend/x402/server';

const app = express();

app.get('/api/premium-data', createX402Middleware());

app.get('/api/premium-data', (req, res) => {
  // After successful payment, serve the premium content
  res.json({ data: 'Premium content here' });
});
```

### Legacy mode

Set `X402_USE_LEGACY=1` to use the legacy JSON challenge format with SHA-256(nonce)[0:28] memo:

```bash
X402_USE_LEGACY=1
```

### Environment Variables

| Variable | Description | Default |
|---|---|---|
| `X402_USE_LEGACY` | Use legacy flow (`1`) or v2 (`0`) | `0` (v2) |
| `X402_FACILITATOR_URL` | Optional facilitator URL for verification/settlement | — |

### Version detection

**v2 challenges** contain:
- `x402Version: '2.0'` field, **or**
- `accepts: [{ scheme: 'exact', ... }]` array

**Legacy challenges** are plain JSON objects without these fields.

## x402 Payment Flow

Nodal AI implements the [x402](https://github.com/x402-foundation/x402) protocol so the agent can pay for gated resources autonomously. The verified flow below covers what happens once `PayFiAgent.run()` is dispatched an `x402_respond` task — the upstream step of a resource server actually issuing the 402 challenge happens outside this codebase (in whatever client first calls `PayFiAgent.run()`), so it's described in prose rather than diagrammed.

```mermaid
sequenceDiagram
    participant C as Caller
    participant PA as PayFiAgent
    participant X as X402PaymentTool
    participant ST as StellarPaymentTool
    participant H as Horizon

    C->>PA: run({ type: "x402_respond", payload })
    PA->>PA: reserveSpendingLimit(amount) → reservationId
    PA->>X: respond(challenge)
    X->>X: X402ChallengeSchema.parse(challenge)
    Note over X: reject if amount > AGENT_SPENDING_LIMIT<br/>reject if expiresAt has passed
    X->>ST: execute({ destination: payTo, amount, memo })
    ST->>H: sign + submit transaction
    H-->>ST: txHash, ledger
    ST-->>X: { txHash, ledger }
    X-->>PA: X402PaymentProof
    PA->>PA: spendingTracker.commit(reservationId)
    PA-->>C: AgentResult
```

In practice, the `payload` handed to `run()` is the parsed body of a `402 Payment Required` response from a resource server, conforming to `X402ChallengeSchema` — but the HTTP exchange that obtains and replays that challenge is the caller's responsibility, not `X402PaymentTool`'s.

### Spending limit guard

Before `PayFiAgent.run()` delegates to `X402PaymentTool`, it calls `reserveSpendingLimit()` on the payload's `amount` field. This reserves the amount against the rolling-window cumulative limit. If the amount exceeds `config.AGENT_SPENDING_LIMIT` (either individually or cumulatively), the task throws immediately and `X402PaymentTool.respond()` is never invoked. On successful submission the reservation is committed; on failure it is released so the amount is not counted against the window.

### `X402ChallengeSchema`

Once past the spending check, `X402PaymentTool.respond()` validates the challenge against this schema before doing anything else:

| Field         | Type                    | Description                                                                                                              |
| ------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `resource`    | `string` (URL)          | The URL of the resource being gated. Must be a valid URL.                                                                |
| `amount`      | `string`                | The amount due, as a string to avoid floating-point precision issues in transit.                                         |
| `assetCode`   | `string`                | The Stellar asset code to pay in (e.g. `USDC`, or `XLM` for native). Defaults to `config.X402_ASSET_CODE`.               |
| `assetIssuer` | `string`                | The issuing account of the asset. Defaults to `config.X402_ASSET_ISSUER`. Ignored when `assetCode` is `XLM`.             |
| `payTo`       | `string`                | The recipient Stellar account. Must be exactly 56 characters (a valid Stellar public key).                               |
| `nonce`       | `string` (UUID v4)      | A unique identifier for this challenge, used to correlate the resulting payment with the original request.               |
| `expiresAt`   | `string` (ISO datetime) | The deadline after which the challenge is no longer valid. Checked against `new Date()` before any payment is attempted. |
| `network`     | `string` (optional)     | CAIP-2 network the payment must settle on (`stellar:testnet`, `stellar:pubnet`, `stellar:futurenet`). When present it must match the agent's network, or the challenge is rejected before payment. |

If `rawChallenge` doesn't conform to this shape, `X402ChallengeSchema.parse()` throws and no payment is attempted.

### Asset and price guards

After parsing, `respond()` refuses challenges whose terms the operator has not approved:

- **Spoofed issuer** — a challenge for a known asset code (`X402_ASSET_CODE`, plus any code listed in `X402_ALLOWED_ASSETS`) must use one of that code's configured issuers. A `USDC` challenge naming any other issuer fails with `x402: assetIssuer <G…> is not a trusted issuer for USDC`.
- **Unexpected asset** — when `X402_ALLOWED_ASSETS` is set (comma-separated `XLM` or `CODE:ISSUER` entries), any other asset fails with `x402: asset <asset> is not in X402_ALLOWED_ASSETS`.
- **Over-max price** — when `X402_MAX_PRICE` is set, a challenge `amount` above it fails with `x402: challenge amount <amount> exceeds X402_MAX_PRICE of <max>`.

### Nonce → memo derivation

The challenge's `nonce` is a UUID v4 (36 characters), but Stellar's text memo field caps at 28 bytes. `X402PaymentTool` truncates it directly:

```typescript
memo: challenge.nonce.slice(0, 28);
```

This embeds enough of the nonce on-chain for a resource server to correlate a settled transaction with the original challenge by memo lookup on Horizon. Note this is a string truncation, not a hash — a resource server verifying the proof should compare against the same `slice(0, 28)` of the nonce it issued.

### `X402PaymentProof`

Once `StellarPaymentTool.execute()` returns a settled `txHash`, `respond()` builds and returns:

```typescript
interface X402PaymentProof {
  protocol: "x402"; // protocol tag, always "x402"
  network: string; // CAIP-2 ID of config.STELLAR_NETWORK, e.g. "stellar:testnet" (toCaip2 in backend/network.ts)
  txHash: string; // settled Stellar transaction hash
  nonce: string; // the original challenge nonce, in full
  payer: string; // the agent's Stellar public key
  signedAt: string; // ISO timestamp the proof was issued
}
```

The proof carries no embedded signature of its own. Verification is delegated to whatever consumes the proof: it looks up `txHash` on Horizon and confirms the payment's destination, amount, and memo match what the original challenge demanded. The proof is a pointer to on-chain truth, not a self-contained credential.

One thing to flag for reviewers: `StellarPaymentTool.execute()` does **not** run a Soroban simulation pass before submission — its own comments note that Horizon has no simulation endpoint, so it validates the transaction envelope locally, signs, and submits directly. Simulation-before-broadcast is real elsewhere in this codebase (`SorobanInvokeTool`), but not on this payment path — worth keeping the README's general security claims scoped accordingly if they currently imply otherwise project-wide.

### Minimal usage example

```typescript
import { PayFiAgent } from "./backend/agent";

const agent = new PayFiAgent();

// `challenge` is the parsed JSON body of a 402 response from a resource server
const result = await agent.run({
  type: "x402_respond",
  payload: challenge,
});

if (result.success) {
  const proof = result.data; // X402PaymentProof
  // retry the original resource request, attaching `proof`
}
```

See [`backend/agent.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/backend/agent.ts) for task dispatch and the spending-limit guard, and [`backend/tools/X402PaymentTool.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/backend/tools/X402PaymentTool.ts) for challenge validation and proof construction.

### Discovery: publishing prices for paid endpoints

A seller can publish what its paid endpoints cost so agents can read the price before calling them. [`backend/x402/middleware.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/backend/x402/middleware.ts) builds an OpenAPI 3.1 document from the route config and serves it at `/.well-known/openapi.json`. Each paid operation gets a `402` response and an `x-payment-info.offers[]` entry with `amount` (stroops), `price` (decimal), `asset`, `currency`, CAIP-2 `network` and `payTo`:

```typescript
import { x402DiscoveryMiddleware, discoverPaymentOffers } from "./backend/x402/middleware";

// Seller (Express or plain http)
app.use(x402DiscoveryMiddleware({
  title: "Paid Data API",
  routes: [{ method: "get", path: "/data", price: "0.01", payTo: "G..." }],
}));

// Buyer: read the price without calling the route
const [offer] = (await discoverPaymentOffers("https://api.example.com", "GET", "/data")) ?? [];
```

The document is advisory; the 402 challenge stays authoritative for what is actually charged.

## MPP Charge (facilitator-free payments)

[`backend/payments/mpp.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/backend/payments/mpp.ts) implements the client side of [MPP](https://paymentauth.org/draft-stellar-charge-00) Charge (`protocol: 'mpp-charge'`): each paid request is settled by an on-chain SEP-41 `transfer` through a Stellar Asset Contract, with no facilitator. `MppChargeClient.fetch()` sends the request, answers a `402` `WWW-Authenticate: Payment … method="stellar", intent="charge"` challenge with a signed transfer in an `Authorization: Payment …` credential, and returns the paid response with an `MppChargePayment` record (protocol, amount, recipient, and the settlement hash from `Payment-Receipt`).

```typescript
import { MppChargeClient } from "./backend/payments/mpp";

const { response, payment } = await new MppChargeClient().fetch("https://api.example.com/data");
```

It signs with the agent signer and applies the same spending policy as other value-moving tasks: the kill switch, `AGENT_SPENDING_LIMIT`, the mainnet cap, and a reservation in the rolling spending window. Before signing, it checks that the simulated transaction authorizes exactly the requested transfer and nothing else. The agent pays its own network fee; server-sponsored (`feePayer`) challenges are rejected.

### x402 vs MPP Charge

| | x402 (`x402_respond`) | MPP Charge (`MppChargeClient`) |
|---|---|---|
| Settlement | Classic Stellar payment operation, one per request | Soroban SEP-41 `transfer` through a SAC, one per request |
| Facilitator / third party | Standard x402 uses a facilitator; this implementation pays `payTo` directly via Horizon | None. The resource server broadcasts the signed transfer itself |
| Challenge | JSON body of the `402` response | `WWW-Authenticate: Payment` header (base64url request) |
| Proof sent back | `X402PaymentProof` (tx hash, nonce-derived memo) | `Authorization: Payment` credential carrying the signed transaction XDR |
| Agent needs XLM for fees | Yes | Yes (sponsored `feePayer` mode not supported here) |
| Replay protection | Nonce store + memo binding | HMAC-bound challenge `id` verified by the server |
| Best for | Servers that already speak x402 | Self-hosted deployments with no third-party dependency |

### MPP Session

> 🧪 **Prototype.** No escrow contract is deployed, no funds move, and it refuses mainnet. Do not treat a closed channel as settled.

[`backend/payments/mpp_session.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/backend/payments/mpp_session.ts) models a payment channel: `openChannel` reserves the total, `commitPayment` signs an off-chain balance update, and `closeChannel` updates local state and throws `SimulatedChannelError`.

```typescript
import { MppSessionClient } from "./backend/payments/mpp_session";

const client = new MppSessionClient();
const channel = await client.openChannel("G...", "C...", "100000000", 3600); // base units, seconds
await client.commitPayment(channel.id, "1000000");
```

Config: `AGENT_SPENDING_LIMIT`, `SPENDING_LIMITS`, `SPENDING_WINDOW_MS`, `MPP_SESSION_SWEEP_INTERVAL_MS`. [Guide](../guide/mpp.md) · [Design](https://github.com/Nodal-stellar/Nodal-AI/blob/main/docs/design/mpp-session.md)
