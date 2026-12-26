---
description: Runnable example scripts for every Nodal AI task type.
---

# Examples

## Examples

Runnable scripts in `scripts/examples/` demonstrate each `TaskType` with real payloads. Copy `.env.example` to `.env` and fill in your values, then run any script with:

```bash
npx ts-node scripts/examples/<script>.ts
```

### `send_xlm.ts` — stellar_payment

Sends 1 XLM to a recipient account on testnet.

```bash
npx ts-node scripts/examples/send_xlm.ts
```

### `invoke_escrow.ts` — soroban_invoke

Calls `get_state` on a deployed escrow contract (simulate-only, no broadcast). Pass the contract address via `CONTRACT_ID`:

```bash
CONTRACT_ID=C... npx ts-node scripts/examples/invoke_escrow.ts
```

### `respond_x402.ts` — x402_respond

Responds to a sample x402 payment challenge and prints the resulting `X402PaymentProof`.

```bash
npx ts-node scripts/examples/respond_x402.ts
```

### `ai_x402_agent.ts` — Full Autonomous AI x402 Payment Flow

A flagship example demonstrating the full value of Nodal AI:

1. **Discovery** — The agent requests data from a paywalled endpoint and discovers it costs money (receives 402 Payment Required)
2. **Planning** — The agent autonomously analyzes the request and plans the payment
3. **Payment** — The agent pays via x402
4. **Data retrieval** — The agent retrieves the paid data

This example demonstrates the complete end-to-end flow:

- Starts a local Express server with a gated `/api/premium-data` endpoint that requires payment
- Agent attempts to access the resource, receives the 402 challenge
- Agent autonomously pays the challenge via `x402_respond`
- Agent accesses the unlocked premium data
- Runs OFFLINE with mocks (no network required) or ONLINE on testnet (with valid `.env` configuration)

```bash
npx ts-node scripts/examples/ai_x402_agent.ts
```

### `x402_full_flow.ts` — Full Autonomous x402 Payment Flow

Demonstrates the complete x402 flow end-to-end: starts a local Express server with a gated `/resource` endpoint, handles the initial request that triggers a `402 Payment Required` challenge, runs the agent to autonomously pay the challenge, and accesses the unlocked resource using the resulting payment proof. Operates offline without live network access using `mockHorizonServer`.

```bash
npx ts-node scripts/examples/x402_full_flow.ts
```

### `multisig_payment.ts` — multisig_payment

Demonstrates the two-phase multisig workflow: first dispatch returns an unsigned XDR for external signature collection, then re-dispatch with collected signatures to submit (simulate-only in this example).

```bash
npx ts-node scripts/examples/multisig_payment.ts
```

### `place_dex_offer.ts` — dex_offer

Places a manage-sell offer on the Stellar DEX. This example creates an offer to sell XLM for USDC at a specified price. Use `action: "create"` to place, `"update"` to modify, or `"delete"` to cancel.

```bash
npx ts-node scripts/examples/place_dex_offer.ts
```

### `query_contract.ts` — soroban_query

Performs a read-only query on a Soroban contract without broadcasting. This example calls `get_state` on a deployed escrow contract to verify state after deployment. Pass the contract address via `CONTRACT_ID`:

```bash
CONTRACT_ID=C... npx ts-node scripts/examples/query_contract.ts
```

### `fee_bump.ts` — fee_bump

Wraps a transaction in a fee-bump envelope for sponsored retry flows. This is useful when the agent needs to pay fees on behalf of a transaction signed by a different account. Pass the inner transaction XDR via `INNER_TX_XDR`:

```bash
INNER_TX_XDR=AAAA... npx ts-node scripts/examples/fee_bump.ts
```

### `trigger_escrow_release.ts` — Event-Driven Escrow Release

> 🧪 **Experimental**, testnet only.

Deploys an escrow, creates a payment trigger filtered by asset code and issuer, sends the buyer's payment, and observes the release. `--approval` holds the release until you approve it. Needs `TRIGGER_ALLOW_PAYMENTS=true` and `CONTRACT_WASM_PATH`; see the [walkthrough](../tutorials/trigger-escrow-release.md).

```bash
npx ts-node scripts/examples/trigger_escrow_release.ts
npx ts-node scripts/examples/trigger_escrow_release.ts --approval
```

### `anchor_deposit.ts` — SEP-0010 + SEP-0006 anchor deposit

Demonstrates a complete PayFi onboarding scenario by combining `StellarIdentityTool` (SEP-0010 web auth) with an anchor USDC deposit flow:

1. Fetches the anchor's `stellar.toml` to discover `WEB_AUTH_ENDPOINT` and `TRANSFER_SERVER`.
2. Authenticates with the anchor via SEP-0010 challenge-response and obtains a JWT.
3. Initiates a SEP-0006 deposit to obtain the anchor's deposit address (and optional memo).
4. Sends a test asset payment to the deposit address via `stellar_payment`.
5. Prints a deposit confirmation summary.

Tested against the [Stellar Demo Anchor](https://testanchor.stellar.org) on testnet.

**Required .env vars** (in addition to the standard set):

| Variable | Description |
|---|---|
| `ANCHOR_URL` | Base URL of the anchor (e.g. `https://testanchor.stellar.org`) |
| `ANCHOR_ASSET_ISSUER` | Issuer account of the anchor asset |

```bash
npx ts-node scripts/examples/anchor_deposit.ts
```

## Usage Example

```typescript
import { PayFiAgent } from "./backend/agent";

const agent = new PayFiAgent();

// Execute a Stellar payment
const result = await agent.run({
  type: "stellar_payment",
  payload: {
    destination: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    amount: "100",
    assetCode: "USDC",
    assetIssuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  },
});

if (result.success) {
  console.log("Payment settled:", result.data);
} else {
  console.error("Payment failed:", result.error);
}

// Clean up
agent.destroy();
```
