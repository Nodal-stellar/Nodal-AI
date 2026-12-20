# Build and Monetise a Paid AI API on Stellar with Nodal x402

> **Part of the Nodal AI Tutorial Series**
>
> This three-part tutorial walks you through paywalling an Express.js API endpoint
> using Nodal's x402 payment protocol on Stellar testnet, making the API discoverable,
> and watching earnings accumulate in the agent's audit dashboard.
>
> **Prerequisites:** Node.js 20+, `npm`, a terminal, and a Stellar testnet account
> (free — Friendbot funds it in seconds).

---

## Overview

The [x402 protocol](https://github.com/x402-foundation/x402) lets a server return an
HTTP `402 Payment Required` response with a machine-readable payment challenge. Any
client running Nodal AI can read that challenge, pay it autonomously on Stellar, and
retry the request with proof of payment — no human in the loop, no API keys, no
subscription sign-up.

This tutorial covers the **seller** side: you own the API and want to charge other
agents (or humans) for each call.

```
Part 1 → Paywall an Express endpoint on testnet
Part 2 → Make the API discoverable (OpenAPI / Bazaar)
Part 3 → Watch earnings in the audit dashboard
```

---

## Part 1 — Paywall an Express Endpoint on Testnet

### 1.1 Create a testnet account and fund it

```bash
# Generate a fresh Stellar keypair
npx ts-node -e "
const { Keypair } = require('@stellar/stellar-sdk');
const kp = Keypair.random();
console.log('Secret:', kp.secret());
console.log('Public:', kp.publicKey());
"
```

Fund the new public key with Friendbot:

```bash
curl "https://friendbot.stellar.org?addr=YOUR_G_ADDRESS"
# Returns {"_links":...} with status 200 on success
```

### 1.2 Scaffold the Express server

```bash
mkdir nodal-paywall-demo
cd nodal-paywall-demo
npm init -y
npm install express @stellar/stellar-sdk zod uuid
npm install --save-dev typescript @types/express @types/node ts-node
npx tsc --init --module commonjs --target es2020 --outDir dist
```

### 1.3 Write the paywall middleware

Create `src/middleware/x402.ts`:

```typescript
import { Request, Response, NextFunction } from "express";
import { Keypair, Horizon } from "@stellar/stellar-sdk";
import { createHash } from "crypto";
import { v4 as uuidv4 } from "uuid";

const ASSET_CODE   = "USDC";
// Circle USDC issuer on testnet
const ASSET_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const PRICE        = "0.10";           // 0.10 USDC per call
const TTL_MS       = 30_000;           // challenge expires in 30 s

// Your server's Stellar account receives payment
const SERVER_KEYPAIR = Keypair.fromSecret(process.env.SERVER_SECRET_KEY!);
const horizon        = new Horizon.Server("https://horizon-testnet.stellar.org");

// In-memory store of paid nonces (use Redis/SQLite in production)
const paidNonces = new Set<string>();

/**
 * Verify that the caller settled a valid x402 challenge for this endpoint.
 * Expects header: `X-Payment-Proof: <JSON-encoded X402PaymentProof>`
 */
export async function x402Guard(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const proofHeader = req.headers["x-payment-proof"] as string | undefined;

  // ── No proof supplied → issue a 402 challenge ────────────────────────────
  if (!proofHeader) {
    const nonce     = uuidv4();
    const expiresAt = new Date(Date.now() + TTL_MS).toISOString();

    res.status(402).json({
      resource:    `${req.protocol}://${req.hostname}${req.originalUrl}`,
      amount:      PRICE,
      assetCode:   ASSET_CODE,
      assetIssuer: ASSET_ISSUER,
      payTo:       SERVER_KEYPAIR.publicKey(),
      nonce,
      expiresAt,
    });
    return;
  }

  // ── Proof supplied → verify on-chain ────────────────────────────────────
  try {
    const proof = JSON.parse(proofHeader);

    // Replay guard
    if (paidNonces.has(proof.nonce)) {
      res.status(402).json({ error: "Nonce already used" });
      return;
    }

    // Look up the transaction on Horizon
    const tx  = await horizon.transactions().transaction(proof.txHash).call();
    const ops = await horizon.operations().forTransaction(proof.txHash).call();
    const op  = ops.records?.[0] as any;

    if (!op) throw new Error("No operations found");

    // Check destination
    if ((op.to ?? op.destination) !== SERVER_KEYPAIR.publicKey()) {
      throw new Error("Payment destination mismatch");
    }

    // Check amount
    if (op.amount !== PRICE) throw new Error("Payment amount mismatch");

    // Check asset
    if ((op.asset_code ?? "XLM") !== ASSET_CODE) throw new Error("Asset mismatch");

    // Check memo = SHA-256(nonce)[0:28]
    const expectedMemo = createHash("sha256")
      .update(proof.nonce)
      .digest("hex")
      .slice(0, 28);
    if (tx.memo !== expectedMemo) throw new Error("Memo/nonce mismatch");

    paidNonces.add(proof.nonce);
    next();
  } catch (err: any) {
    res.status(402).json({ error: `Proof invalid: ${err.message}` });
  }
}
```

### 1.4 Wire up the endpoint

Create `src/server.ts`:

```typescript
import express from "express";
import { x402Guard } from "./middleware/x402";

const app  = express();
const PORT = 3001;

app.use(express.json());

/**
 * GET /api/forecast
 * Returns a mock AI weather forecast. Costs 0.10 USDC per call.
 */
app.get("/api/forecast", x402Guard, (_req, res) => {
  res.json({
    forecast: "Sunny with a high of 25 °C",
    model:    "nodal-weather-v1",
    paidWith: "x402/Stellar",
  });
});

app.listen(PORT, () =>
  console.log(`Server listening on http://localhost:${PORT}`)
);
```

Start the server:

```bash
SERVER_SECRET_KEY=SXXXX... npx ts-node src/server.ts
```

### 1.5 Test the paywall with curl

**Step 1 — trigger the 402:**

```bash
curl -s http://localhost:3001/api/forecast | jq .
# {
#   "resource":    "http://localhost/api/forecast",
#   "amount":      "0.10",
#   "assetCode":   "USDC",
#   "assetIssuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
#   "payTo":       "G...",
#   "nonce":       "uuid-v4-here",
#   "expiresAt":   "2026-..."
# }
```

**Step 2 — pay with Nodal AI and retry:**

```typescript
// pay-and-fetch.ts
import { PayFiAgent } from "nodal-ai/backend/agent";

const agent    = new PayFiAgent();
const endpoint = "http://localhost:3001/api/forecast";

// 1. Fetch the 402 challenge
const challengeRes = await fetch(endpoint);
if (challengeRes.status !== 402) throw new Error("Expected 402");
const challenge = await challengeRes.json();

// 2. Pay the challenge via Nodal AI
const result = await agent.run({ type: "x402_respond", payload: challenge });
if (!result.success) throw new Error(result.error);

const proof = result.data;

// 3. Retry with payment proof
const paidRes = await fetch(endpoint, {
  headers: { "X-Payment-Proof": JSON.stringify(proof) },
});
console.log(await paidRes.json());
// { forecast: "Sunny...", model: "nodal-weather-v1", paidWith: "x402/Stellar" }

agent.destroy();
```

---

## Part 2 — Make the API Discoverable

### 2.1 Add an OpenAPI spec with x402 extension

Install `swagger-ui-express` and create `src/openapi.ts`:

```typescript
import swaggerUi from "swagger-ui-express";
import { Express } from "express";

export const spec = {
  openapi: "3.1.0",
  info: {
    title:       "Nodal Weather API",
    version:     "1.0.0",
    description: "AI weather forecast endpoint monetised with Stellar x402.",
  },
  paths: {
    "/api/forecast": {
      get: {
        summary: "Get AI weather forecast",
        "x-payment": {
          protocol:    "x402",
          assetCode:   "USDC",
          assetIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
          amount:      "0.10",
          network:     "testnet",
        },
        responses: {
          "200": {
            description: "Forecast returned after payment proof verified",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    forecast: { type: "string" },
                    model:    { type: "string" },
                    paidWith: { type: "string" },
                  },
                },
              },
            },
          },
          "402": {
            description: "Payment Required — returns x402 challenge",
          },
        },
      },
    },
  },
};

export function mountDocs(app: Express): void {
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(spec));
  app.get("/openapi.json", (_req, res) => res.json(spec));
}
```

Wire it into `server.ts`:

```typescript
import { mountDocs } from "./openapi";
// ...
mountDocs(app);
```

Restart the server and open `http://localhost:3001/docs` to see the interactive API
explorer. The `x-payment` extension field signals to any x402-aware tool that this
endpoint is paid and provides the payment parameters.

### 2.2 Publish to the Stellar Bazaar (optional)

The [Stellar Bazaar](https://github.com/stellar/bazaar) is a community registry for
Stellar-compatible APIs. Register your endpoint by submitting a pull request with an
entry in the `bazaar.json` manifest:

```json
{
  "name":        "nodal-weather-v1",
  "description": "AI weather forecast, 0.10 USDC per call via x402",
  "url":         "https://your-deployed-api.example.com",
  "openapi":     "https://your-deployed-api.example.com/openapi.json",
  "payment": {
    "protocol":    "x402",
    "assetCode":   "USDC",
    "network":     "mainnet"
  }
}
```

Once registered, any Nodal AI agent can discover and autonomously pay for your API
without any manual configuration.

---

## Part 3 — Watch Earnings in the Audit Dashboard

### 3.1 Read the agent's audit log

Nodal AI persists every task result to SQLite at `./agent.db`. Query it directly:

```bash
sqlite3 agent.db \
  "SELECT task_type, json_extract(data, '$.txHash') AS tx, timestamp
   FROM results
   WHERE task_type = 'stellar_payment'
   ORDER BY timestamp DESC
   LIMIT 20;"
```

### 3.2 Use the HTTP status endpoint

The agent's built-in HTTP server exposes `GET /status`, which returns the last 10
task results as JSON:

```bash
curl http://localhost:3000/status | jq '.results[] | {type:.taskType, tx:.data.txHash}'
```

### 3.3 Watch earnings from Horizon

Poll your server account's payment history directly from Stellar Horizon:

```typescript
import { Horizon } from "@stellar/stellar-sdk";

const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const SERVER_PUBLIC_KEY = "G..."; // your server's G-address

// Stream all incoming payments in real time
horizon
  .payments()
  .forAccount(SERVER_PUBLIC_KEY)
  .stream({
    onmessage: (payment: any) => {
      if (payment.type !== "payment") return;
      console.log(`Received ${payment.amount} ${payment.asset_code} from ${payment.from}`);
      console.log(`  tx: ${payment.transaction_hash}`);
      console.log(`  memo: ${payment.transaction?.memo}`);
    },
  });
```

### 3.4 Build a simple earnings summary

```typescript
import { Horizon } from "@stellar/stellar-sdk";

async function earningsSummary(publicKey: string): Promise<void> {
  const horizon  = new Horizon.Server("https://horizon-testnet.stellar.org");
  const payments = await horizon.payments().forAccount(publicKey).limit(200).call();

  let totalUsdc  = 0;
  let callCount  = 0;

  for (const record of payments.records) {
    const p = record as any;
    if (p.type === "payment" && p.to === publicKey && p.asset_code === "USDC") {
      totalUsdc += parseFloat(p.amount);
      callCount++;
    }
  }

  console.log(`API calls served: ${callCount}`);
  console.log(`Total earned:     ${totalUsdc.toFixed(7)} USDC`);
  console.log(`Average per call: ${(totalUsdc / (callCount || 1)).toFixed(7)} USDC`);
}

earningsSummary("G...");
```

---

## Deploying to Production

1. **Switch to mainnet** — set `STELLAR_NETWORK=mainnet`, update `HORIZON_URL`,
   `SOROBAN_RPC_URL`, and `X402_ASSET_ISSUER` to Circle's mainnet USDC issuer
   (`GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN`).
2. **Store secrets securely** — use `AGENT_SECRET_KEY_ARN` to fetch your server
   keypair from AWS Secrets Manager instead of environment variables.
3. **Persist paid nonces** — replace the in-memory `Set` with a SQLite or Redis store
   so replays are rejected across server restarts.
4. **Set `ALLOWED_X402_ORIGINS`** in the paying agent's `.env` to your domain so only
   your server's challenges are accepted.
5. **Enable the approval gate** — set `APPROVAL_THRESHOLD` to a reasonable ceiling
   (e.g. `"10"`) so large automated payments require a human review.

---

## Summary

| Part | What you built |
|------|----------------|
| 1    | Express endpoint returning `402` challenges and verifying Stellar payment proofs |
| 2    | OpenAPI spec with `x-payment` extension, Swagger UI, and Bazaar registration |
| 3    | Earnings monitoring via SQLite audit log, `/status` endpoint, and Horizon streaming |

The complete source for this tutorial is in `scripts/examples/` — see
`respond_x402.ts` for the paying-agent side and adapt `src/server.ts` above for the
seller side.

---

*Cross-posted on [dev.to](https://dev.to) — search for "Nodal AI x402 Stellar paid API".*
