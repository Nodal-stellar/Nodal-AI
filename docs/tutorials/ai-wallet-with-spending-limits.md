# Give Your AI Agent a Stellar Wallet with Spending Limits in 10 Minutes

> **Part of the Nodal AI Tutorial Series**
>
> This tutorial shows how to connect Nodal AI as an MCP (Model Context Protocol)
> server to Claude Desktop (or any MCP-compatible client), set per-asset spending
> limits and an approval threshold, ask the assistant to pay for something, approve
> the transaction from the dashboard, and inspect the audit log — all on Stellar
> testnet from a clean machine.

---

## What you'll build

```
Claude Desktop (MCP client)
        │  tool calls via MCP
        ▼
  Nodal AI MCP server  ──► Stellar testnet
        │
        ├── spending limit  (AGENT_SPENDING_LIMIT=5)
        ├── approval gate   (APPROVAL_THRESHOLD=1)
        └── audit log       (agent.db)
```

The agent can send payments and invoke contracts autonomously — but every payment
above **1 USDC** is held for your approval before it hits the network.

---

## Prerequisites

| Requirement | Version | Install |
|-------------|---------|---------|
| Node.js | 20+ | [nodejs.org](https://nodejs.org) |
| npm | 10+ | bundled with Node.js |
| Claude Desktop | latest | [claude.ai/download](https://claude.ai/download) |
| Git | any | [git-scm.com](https://git-scm.com) |

> **No Stellar account yet?** One is created for free in Step 2.

---

## Step 1 — Clone and configure Nodal AI

```bash
git clone https://github.com/Nodal-stellar/Nodal-AI.git
cd Nodal-AI
cp .env.example .env
npm install
npm run build
```

---

## Step 2 — Create a testnet account

```bash
# 1. Generate a keypair
npx ts-node -e "
const { Keypair } = require('@stellar/stellar-sdk');
const kp = Keypair.random();
console.log('Secret:', kp.secret());
console.log('Public:', kp.publicKey());
"
```

Copy the **Secret** key (starts with `S`) and the **Public** key (starts with `G`).

```bash
# 2. Fund it with Friendbot (testnet only — free XLM)
curl "https://friendbot.stellar.org?addr=YOUR_G_ADDRESS"
```

A `200` response means your account now holds 10,000 XLM on testnet.

**Screenshot — Friendbot success response:**

![Friendbot funds the account with 10,000 XLM](../public/screenshots/friendbot-funded.png)

---

## Step 3 — Configure the .env file

Open `.env` and fill in these values (keep everything else as the defaults):

```dotenv
# Network — stay on testnet for this tutorial
STELLAR_NETWORK=testnet
HORIZON_URL=https://horizon-testnet.stellar.org
SOROBAN_RPC_URL=https://soroban-testnet.stellar.org

# Your new keypair — paste the S... key printed by Step 2
AGENT_SECRET_KEY=<your-secret-key-from-step-2>

# Spending limits — the agent may spend at most 5 USDC in any single payment
AGENT_SPENDING_LIMIT=5

# Approval gate — payments above 1 USDC are held for your approval
APPROVAL_THRESHOLD=1

# USDC on testnet
X402_ASSET_CODE=USDC
X402_ASSET_ISSUER=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5

# Health server port
HEALTH_PORT=3000
```

> **Security note:** `AGENT_SECRET_KEY` never leaves your machine. Nodal AI stores
> the keypair in a closure and never logs the secret. See
> [backend/config.ts](../../backend/config.ts) for the security invariants.

---

## Step 4 — Add Nodal AI as an MCP server in Claude Desktop

Open Claude Desktop's settings file:

- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

Add Nodal AI under `mcpServers`:

```json
{
  "mcpServers": {
    "nodal-ai": {
      "command": "node",
      "args": ["/absolute/path/to/Nodal-AI/dist/index.js"],
      "env": {
        "STELLAR_NETWORK":    "testnet",
        "HORIZON_URL":        "https://horizon-testnet.stellar.org",
        "SOROBAN_RPC_URL":    "https://soroban-testnet.stellar.org",
        "AGENT_SECRET_KEY":   "<your-secret-key-from-step-2>",
        "AGENT_SPENDING_LIMIT": "5",
        "APPROVAL_THRESHOLD": "1",
        "X402_ASSET_CODE":    "USDC",
        "X402_ASSET_ISSUER":  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        "HEALTH_PORT":        "3000"
      }
    }
  }
}
```

Replace `/absolute/path/to/Nodal-AI` with the actual path where you cloned the repo,
and replace `SXXX…` with your secret key.

Restart Claude Desktop. The Nodal AI tools should appear in the tool picker.

**Screenshot — Claude Desktop showing Nodal AI tools connected:**

![Claude Desktop with Nodal AI MCP tools listed](../public/screenshots/claude-mcp-tools.png)

---

## Step 5 — Ask the assistant to make a payment

In Claude Desktop, type:

> "Send 0.50 USDC to `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
> as a test payment."

Because 0.50 USDC is **below** the 1 USDC approval threshold, Claude will dispatch it
immediately via the `stellar_payment` tool and confirm the transaction hash.

**Screenshot — Claude executing a sub-threshold payment:**

![Claude showing a successful payment below the threshold](../public/screenshots/claude-payment-success.png)

---

## Step 6 — Trigger the approval gate

Now ask for a larger payment:

> "Send 2 USDC to `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`."

Because 2 USDC **exceeds** the 1 USDC threshold, the agent holds the transaction and
returns an `approvalId`:

```json
{
  "success": false,
  "taskType": "stellar_payment",
  "pendingApproval": true,
  "approvalId": "apr_01J..."
}
```

**Screenshot — Claude reporting a pending approval:**

![Claude showing the payment is held pending approval](../public/screenshots/claude-pending-approval.png)

---

## Step 7 — Approve from the dashboard

The agent's HTTP server runs on port 3000. List pending approvals:

```bash
curl http://localhost:3000/approvals
# {
#   "approvals": [{
#     "id":        "apr_01J...",
#     "task":      { "type": "stellar_payment", "payload": { ... } },
#     "createdAt": "2026-..."
#   }]
# }
```

Approve the held transaction:

```bash
curl -X POST http://localhost:3000/approvals/apr_01J... \
     -H "Content-Type: application/json" \
     -d '{"action": "approve"}'
# { "success": true, "data": { "txHash": "abc123..." } }
```

Or deny it:

```bash
curl -X POST http://localhost:3000/approvals/apr_01J... \
     -H "Content-Type: application/json" \
     -d '{"action": "deny"}'
```

**Screenshot — Approving a transaction via the HTTP API:**

![Terminal showing the approve curl command and 200 response](../public/screenshots/approval-api-approve.png)

> **Tip:** Protect the approvals endpoint in production by setting `WEBHOOK_SECRET` in
> `.env`. Requests then require a `Bearer <secret>` header.

---

## Step 8 — Inspect the audit log

Every task execution is persisted to `agent.db`. Query it with SQLite:

```bash
sqlite3 agent.db \
  "SELECT id, task_type, success, json_extract(data,'$.txHash') AS tx, timestamp
   FROM results ORDER BY timestamp DESC LIMIT 10;" \
  -separator " | "
```

You should see both the sub-threshold payment (auto-executed) and the approved payment:

```
1 | stellar_payment | 1 | abc123... | 2026-12-17T10:00:01Z
2 | stellar_payment | 1 | def456... | 2026-12-17T10:01:15Z
```

Verify either transaction on the Stellar testnet explorer:

```
https://stellar.expert/explorer/testnet/tx/abc123...
```

**Screenshot — Stellar Expert showing the confirmed transaction:**

![Stellar Expert transaction detail page](../public/screenshots/stellar-expert-tx.png)

---

## Understanding the safety layers

Nodal AI enforces three independent spending controls:

| Layer | Controlled by | What it does |
|-------|---------------|--------------|
| Per-payment cap | `AGENT_SPENDING_LIMIT` | Blocks any single payment above this value |
| Mainnet hard cap | Hardcoded (10,000) | Absolute ceiling on mainnet regardless of config |
| Rolling-window cap | `AGENT_SPENDING_LIMIT` + `SPENDING_WINDOW_MS` | Rejects if cumulative spend in the window would exceed the limit |
| Approval gate | `APPROVAL_THRESHOLD` | Holds tasks above this amount for human review |

The agent also has a **kill switch**: set `AGENT_SPENDING_LIMIT=0.0000001` (minimum
positive value) to effectively freeze all payments without stopping the server.

---

## Going further

- **MCP with ChatGPT / OpenAI Agents SDK** — the same `mcp.json` configuration works
  with any MCP-compatible client. Replace Claude Desktop with your preferred LLM tool.
- **Custom tools** — extend `PayFiAgent` with your own tool classes and expose them as
  MCP capabilities.
- **Soroban contracts** — ask Claude to invoke your escrow contract via
  `soroban_invoke` for programmable release of funds.
- **Webhooks** — set `WEBHOOK_URL` to receive a POST notification on every completed
  or failed task.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| "AGENT_SECRET_KEY is not a valid Stellar secret key" | Key doesn't start with `S` or is wrong length | Regenerate with Friendbot |
| "Payment amount exceeds AGENT_SPENDING_LIMIT" | Amount > configured limit | Lower the amount or raise the limit in `.env` |
| Approvals endpoint returns 401 | `WEBHOOK_SECRET` is set | Add `-H "Authorization: Bearer <secret>"` |
| Claude doesn't see Nodal AI tools | MCP server didn't start | Check `dist/index.js` exists (`npm run build`) |
| Friendbot returns 400 | Account already funded | Skip Step 2 — account already exists |

---

*This tutorial is promoted in the [README Try it section](../../README.md#try-it).*
