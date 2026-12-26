# Nodal AI

[![CI](https://github.com/Nodal-stellar/Nodal-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/Nodal-stellar/Nodal-AI/actions/workflows/ci.yml)

<p align="center"><img src="./docs/public/logo.png" alt="Nodal AI logo" width="96"></p>

---

## Try it in 60 seconds

```bash
npm install && npm run demo          # throwaway testnet accounts, a paywalled API, and an agent that pays it
npm create nodal-agent@latest my-agent   # scaffold your own project from a template
```

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Nodal-stellar/Nodal-AI)
[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/template?template=https://github.com/Nodal-stellar/Nodal-AI)

One-click deploys run a testnet agent; you only paste a testnet secret key. Kubernetes users: see the [Helm chart](./deploy/README.md#kubernetes-helm).

> **Using an AI coding assistant?** Point it at [llms.txt](https://nodal-stellar.github.io/Nodal-AI/llms.txt) or [llms-full.txt](https://nodal-stellar.github.io/Nodal-AI/llms-full.txt).

## Why Nodal AI?

In the era of **PayFi**, payments are no longer just passive transfers they are programmable, autonomous, and integrated into the global financial fabric. Nodal AI bridges the gap between AI reasoning and Stellar's high-speed, low-cost network.

- **Autonomous PayFi:** Built-in support for the `x402` payment standard, enabling seamless machine-to-machine value exchange.
- **Modular Architecture:** Swap in new tools, chain actions, and orchestrate complex workflows without touching core signing logic.
- **Safety-First Design:** Every transaction is simulated via Soroban RPC before broadcast, and all secrets remain strictly externalized.

---

## Built with Nodal

See what others have built, and add your own project, in the
[showcase gallery](https://nodal-stellar.github.io/Nodal-AI/showcase).

---

## Feature Status

What's real and what's simulated. `stable` features are production-ready, `beta` features work but may still change, `experimental` features are early and testnet-first, and `simulated` features move no real funds and refuse to run with `STELLAR_NETWORK=mainnet`. This table is generated from [`docs/features.json`](./docs/features.json) and kept in sync by `tests/feature_status.test.ts`.

| Feature | Status | Notes |
|---|---|---|
| Stellar payments (`stellar_payment`, path, batch) | `stable` | Spending limit and mainnet cap enforced before submit. |
| Soroban invoke / query | `stable` | Every invocation is simulated before broadcast; `simulateOnly` for dry runs. |
| x402 payments | `stable` | Pays `payTo` directly via Horizon; no facilitator. |
| Spending limits and kill switch | `stable` | Per-asset reserve / commit / release in a rolling window. |
| Approval decisions | `stable` | Human-in-the-loop holds for value-moving tasks. |
| Friendbot funding | `stable` | Testnet and futurenet only. |
| Remote signer backends | `beta` | `local` is the default; Vault transit via `SIGNER_BACKEND`. |
| Cross-border payments (SEP-31) | `beta` | Depends on the receiving anchor's SEP-10/12/31/38 support. |
| MPP Charge | `beta` | Client side only; one on-chain SEP-41 transfer per request. |
| Escrow contract | `beta` | Exercised on testnet in the examples and E2E tests. |
| MCP server | `experimental` | Start on testnet with payments off. |
| Triggers | `experimental` | Library API; the trigger escrow walkthrough is testnet only. |
| Natural-language planning | `experimental` | Plans keep read-only steps only. |
| On-chain policy account | `experimental` | Prototype contract in `contracts/agent_policy/`. |
| MPP Session | `simulated` | No escrow is deployed and no funds move; refused on mainnet. |
| Nano payments (`nano_payment`) | `simulated` | Receipt hash is generated locally, not from a signed block; refused on mainnet. |

---

## Architecture

Nodal AI is built on a clean, three-pillar separation of concerns. For a deep dive into the system design, tool dispatch, simulation gates, and state machines, please read the [Architecture Guide](./ARCHITECTURE.md).

If you are new to the Stellar-specific terms used throughout the repo, see the [Glossary](./GLOSSARY.md).

```text
/
├── backend/            # Agent orchestration (TypeScript/Node.js)
├── contracts/          # Soroban smart contracts (Rust)
└── tests/              # E2E & integration tests (Vitest)

```

---

## Try it

| Tutorial | Time | What you build |
|----------|------|----------------|
| [🔑 AI wallet with spending limits](./docs/tutorials/ai-wallet-with-spending-limits.md) | 10 min | Connect Claude Desktop to Nodal AI on Stellar testnet with per-asset caps and an approval gate |
| [💸 Build a paid AI API with x402](./docs/tutorials/paid-ai-api-with-x402.md) | 30 min | Paywall an Express endpoint, add OpenAPI discoverability, and stream earnings on-chain |

## Prerequisites

Before you begin, ensure you have the following installed:

### Required

- **Node.js** 22 or later ([Download](https://nodejs.org/))
- **npm** (comes with Node.js)
- **Git** ([Download](https://git-scm.com/))
- **Rust** toolchain with `wasm32-unknown-unknown` target ([Install via rustup](https://rustup.rs/))
  ```bash
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
  rustup target add wasm32-unknown-unknown
  ```

### Optional

- **Stellar CLI** - For contract deployment and advanced operations
  ```bash
  cargo install stellar-cli
  ```
- **Docker** - For containerized development and testing ([Download](https://www.docker.com/))

### Quick Check

Run the built-in doctor script to verify your environment:

```bash
npm run doctor
```

This checks that all required tools are installed at the correct versions.

---

## Quick Start

1. **Clone & Verify Environment:**

   ```bash
   git clone https://github.com/Nodal-stellar/Nodal-AI.git
   cd Nodal-AI
   npm run doctor
   ```

2. **Configure Environment:**

   ```bash
   cp .env.example .env
   npm run setup
   ```

   The interactive `setup` script will prompt you for required values, or you can edit `.env` manually. At minimum, configure:
   - `AGENT_SECRET_KEY`
   - `HORIZON_URL`
   - `SOROBAN_RPC_URL`
   - `X402_ASSET_ISSUER`

   See [`.env.example`](./.env.example) for the full list of variables and their descriptions.

3. **Install Dependencies:**

   ```bash
   npm install
   ```

4. **Verify Installation:**
   ```bash
   npm run build
   npm run test:all
   ```

   > **Note:** `npm run test:all` runs both TypeScript and Rust tests. For TypeScript-only verification, use `npm run test:ts`.

Stuck on an error such as `op_no_trust`, `tx_bad_seq`, a 403 from the facilitator or an unfunded testnet account? See the [FAQ and Troubleshooting](./docs/guide/faq.md) page.

---

## Development & Testing

### Backend (TypeScript)

The `backend/` pillar contains the "Agent Brain." Use it to define tools and manage agent state.

- `npm run build`: Compiles the TypeScript agent core.

### Smart Contracts (Rust/Soroban)

The `contracts/` pillar holds your escrow and payment logic.

- `cd contracts/escrow && cargo test`: Run the suite of Soroban unit tests to ensure contract safety.

### Integration Testing

We use `Vitest` to ensure the entire flow—from AI reasoning to network settlement—works as expected.

- `npm run test:ts`: Executes the `/tests` suite (excluding E2E).
- `npm run test:ui`: Runs the test suite with the interactive Vitest UI.

---

## Docker

Nodal AI includes a multi-stage Dockerfile and Docker Compose stack for local development, testing, and deployment.

### Running with Docker Compose

1. **Start the local Stellar network and Nodal agent:**

   ```bash
   docker-compose up --build
   ```

   This will spin up:
   - `stellar-quickstart` at `http://localhost:8000` (Horizon) and `http://localhost:8000/soroban/rpc` (Soroban RPC).
   - `agent` which automatically connects to the quickstart services once they are healthy.

2. **Stop the services and clean up containers:**
   ```bash
   docker-compose down
   ```

### Run Tests in Docker

There are two ways to run the test suite in Docker, depending on how much of the stack you need:

**Full stack (`test` profile):** builds and boots `stellar-quickstart` *and* the `agent` HTTP server, then runs the test runner against both. Use this when you need to exercise the running `agent` container itself:

```bash
docker-compose --profile test up --build
```

**Tests only (`test-only` profile):** skips building/booting the `agent` service entirely and only starts `stellar-quickstart` plus the test runner. This is faster and is the recommended default for local iteration and CI, since the test suite talks directly to `stellar-quickstart` and does not require the standalone `agent` server to be running:

```bash
docker-compose --profile test-only up --build --abort-on-container-exit --exit-code-from test-runner-only
```

`--exit-code-from test-runner-only` makes the compose command exit with the test runner's exit code, so CI correctly detects test failures.

### Storage Backends & Migrations

State (spending window, x402 nonces, audit log, agent results) lives in SQLite at `DB_PATH` by default, which suits a single instance. To run several instances against one shared store, set `STORAGE_BACKEND=postgres` and `DATABASE_URL`. The `postgres` profile starts Postgres, a Postgres-backed agent on port 3001 and the shared storage test suite:

The shared SQLite connection sets `journal_mode=WAL`, `busy_timeout=5000` and `foreign_keys=ON` on open (#962), so the health server, SSE polling and the agent contending for the same database file retry instead of failing with `SQLITE_BUSY` under load.

```bash
docker compose --profile postgres up --build agent-postgres
docker compose --profile postgres run --rm test-runner-postgres
```

Schema changes are numbered SQL files in [`backend/db/migrations/`](./backend/db/migrations/) (`postgres/` holds the Postgres equivalents). Pending files are applied at startup inside a transaction and recorded in `schema_version`. To change the schema, add the next `NNN_<name>.sql` for both backends. Never edit a migration that has already shipped.

### Data Retention (#963)

`agent_results`, decided/expired `pending_approvals` and `trigger_events` dedupe rows grow without bound for a long-running agent. A daily job (`backend/retention.ts`, interval set by `RETENTION_JOB_INTERVAL_MS`) deletes rows older than `RETENTION_DAYS_RESULTS`, `RETENTION_DAYS_APPROVALS` and `RETENTION_DAYS_TRIGGER_EVENTS` respectively (all default to 30 days), and opportunistically prunes expired idempotency keys and x402 rate-limit records past their own windows. The hash-chained `audit_log` is never touched — pruning it would break the chain. Run the same sweep on demand, or from an external cron instead of in-process, with:

```bash
npm run db:prune
```

### Playground

Type a goal, approve the plan and watch the transaction land on testnet, with throwaway accounts:

```bash
cd apps/playground && npm install && npm start
```

See [`apps/playground/README.md`](./apps/playground/README.md).

### Visual Dashboard

A web-based dashboard provides real-time monitoring and control of your Nodal agent:

```bash
docker compose --profile dashboard up --build
```

The dashboard runs on port 5173 and includes:
- **Live spending gauge** showing current spend against your limit
- **Task history** with success/failure status
- **Pending approvals** queue with approve/deny actions
- **Pause/Resume button** to halt value-moving tasks during incidents
- **Real-time updates** via SSE stream

See [`apps/dashboard/README.md`](./apps/dashboard/README.md) for full documentation and screenshots.

---

## Development Environment (Devcontainer & Codespaces)

One click: [Open in GitHub Codespaces](https://codespaces.new/Nodal-stellar/Nodal-AI) or [Open in Gitpod](https://gitpod.io/#https://github.com/Nodal-stellar/Nodal-AI).

For zero-setup provisioning, Nodal AI ships a [VS Code Dev Container](https://containers.dev/) configuration in [`.devcontainer/`](./.devcontainer/devcontainer.json). It gives you Node 22 (LTS), the Rust toolchain (with the `wasm32-unknown-unknown` target), and the Stellar CLI, pre-installed, with no local setup required.

**Using VS Code:**

1. Install the [Dev Containers extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers).
2. Open the repository in VS Code and select **"Reopen in Container"** when prompted (or run the **Dev Containers: Reopen in Container** command).
3. Wait for [`.devcontainer/post-create.sh`](./.devcontainer/post-create.sh) to finish installing `rustup`, the `wasm32-unknown-unknown` target, `stellar-cli`, and `npm install` — then you're ready to build, test, and run the example scripts.

**Using GitHub Codespaces:**

Open the repository on GitHub and select **Code → Codespaces → Create codespace on main** — the same `.devcontainer/` configuration provisions the Codespace automatically.

The container forwards port `3000` and preinstalls `dbaeumer.vscode-eslint`, `esbenp.prettier-vscode`, `rust-lang.rust-analyzer`, and `tamasfe.even-better-toml` as recommended extensions.

---

## Security Policy

Security is the foundation of PayFi. See [SECURITY.md](./SECURITY.md) for the full responsible disclosure policy, response SLAs, core security invariants, and secret management guidelines. See [AI Payment Safety](./docs/guide/ai-safety.md) for every way an LLM, MCP client, or event can cause a payment, and which controls apply.

To report a vulnerability privately, use [GitHub Security Advisories](https://github.com/Nodal-stellar/Nodal-AI/security/advisories/new).

### Spending Limit Enforcement

PayFiAgent enforces three layers of spending limits to prevent runaway payments:

- **`AGENT_SPENDING_LIMIT`**: Global per-asset ceiling (used when no per-asset map is configured). Defaults to `"100"`.
- **`SPENDING_LIMITS`** *(new)*: Per-asset limits in the format `ASSET_CODE:LIMIT` (native) or `ASSET_CODE:ISSUER:LIMIT` (credit assets), comma-separated. Example: `XLM:1000,USDC:GA5Z…:500`. When set, each asset is tracked and limited independently.
- **Mainnet Spending Cap**: A hardcoded safety ceiling of **10,000** per single payment on mainnet.

#### Per-Asset Configuration

```bash
# Limit XLM to 1000, USDC to 500 per rolling 24-hour window
SPENDING_LIMITS=XLM:1000,USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN:500

# Deny any asset not in the list (default behaviour)
SPENDING_LIMITS_ALLOW_UNKNOWN=false

# Allow unlisted assets but still apply global limit
SPENDING_LIMITS_ALLOW_UNKNOWN=true
```

#### Key behaviours

| Scenario | Result |
|---|---|
| Asset in `SPENDING_LIMITS` | Per-asset limit enforced |
| Asset not in map, `ALLOW_UNKNOWN=false` | Payment denied |
| Asset not in map, `ALLOW_UNKNOWN=true` | Global `AGENT_SPENDING_LIMIT` applied |
| Empty `SPENDING_LIMITS` (default) | Global `AGENT_SPENDING_LIMIT` applies to all assets |
| Amount uses scientific notation or hex | Rejected by strict stroop parser |

#### Rolling window

All cumulative limits use a rolling window of `SPENDING_WINDOW_MS` (default `86_400_000` ms = 24 hours). The current window usage is available at `GET /spending`.

#### `GET /spending` endpoint

```json
{
  "windowMs": 86400000,
  "usage": [
    { "assetKey": "XLM",         "spent": "490.0000000", "limit": "1000" },
    { "assetKey": "USDC:GA5Z…",  "spent": "200.0000000", "limit": "500"  }
  ]
}
```

#### Atomic reservation & rollback

Spending is tracked with a **reserve → commit / rollback** pattern:
- `reserve()` atomically checks the limit and persists the reservation to SQLite.
- `commit()` confirms the payment completed.
- `rollback()` removes the reservation from memory **and** deletes the persisted row so rolled-back spend is not counted after a process restart (fixes [#731](https://github.com/Nodal-stellar/Nodal-AI/issues/731)).

#### BigInt stroop arithmetic

All amount comparisons use integer stroop arithmetic (`BigInt`) — `parseFloat` is never used on monetary values. This prevents precision loss and rejects inputs like `1e3`, `0x10`, or ` 5 ` that Stellar would reject (fixes [#734](https://github.com/Nodal-stellar/Nodal-AI/issues/734)).

1. **Per-payment cap** (`AGENT_SPENDING_LIMIT`): A configurable per-task ceiling (set via environment variable). Before every value-moving task the orchestrator calls `reserveSpendingLimit()` in `backend/agent.ts`, which checks the requested amount against `AGENT_SPENDING_LIMIT`. If it exceeds the limit the task fails immediately — the tool is never invoked.
2. **Mainnet hard cap**: A hardcoded safety ceiling of **10,000** on mainnet. Even if `AGENT_SPENDING_LIMIT` is misconfigured above this value, any single payment above 10,000 is blocked on mainnet.
3. **Rolling-window cumulative cap**: All committed spends are tracked in a sliding time window (`SPENDING_WINDOW_MS`, default 24 h). If the sum of committed spends within the window would exceed `AGENT_SPENDING_LIMIT`, the reservation is rejected before the tool runs.

#### Reserve / commit / release (issue #729)

Spend is *reserved* before the transaction is submitted and only *committed* after successful network confirmation. If submission fails (network error, `op_underfunded`, `tx_bad_seq`, etc.) the reservation is *released* — the phantom spend never counts against the window. This replaces the old `record-before-submit` pattern where a failed payment would permanently consume quota.

#### Per-task spending field (issue #728)

| Task type | Field counted toward the limit |
|-----------|-------------------------------|
| `stellar_payment` | `amount` |
| `x402_respond` | `amount` |
| `path_payment` | `sendAmount` (the asset leaving the agent's account) |
| `multisig_payment` | `amount` (only when enough signatures are present to submit; unsigned-XDR responses are free) |
| `batch_payment` | Sum of all `payments[i].amount` values |
| `dex_offer` | `amount` (sell amount; `delete` actions pass `"0"` internally and are free) |
| `fee_bump` | Not tracked (cost is denominated in stroops, not the payment asset) |
| `soroban_invoke` / `soroban_query` | Not tracked (no asset transfer) |
| `account_info` / `balance_check` / `change_trust` | Not tracked (read-only or trustline ops) |
These limits apply to:
- Direct `stellar_payment` tasks via `StellarPaymentTool`
- `x402_respond` tasks that trigger automatic payment via `X402PaymentTool`
- `soroban_invoke` tasks whose contract calls internally move funds. A contract invocation can trigger Stellar Asset Contract (SAC) transfers (`transfer`, `transfer_from`, `burn`) that are invisible in the request payload, so `SorobanInvokeTool` derives the amount from the mandatory Soroban simulation: it sums the simulated SAC events that debit the agent, rejects the invocation when the total exceeds the limit (error: `"Contract invocation transfers X ... exceeds AGENT_SPENDING_LIMIT of Y"`), and records within-limit spends into the same rolling spending window as payments. Dry-runs (`simulateOnly: true`) are checked but never recorded, since no funds move.

### Webhook Signatures

When `WEBHOOK_URL` and `WEBHOOK_SECRET` are set, every webhook POST carries:

| Header | Value |
| --- | --- |
| `X-Nodal-Timestamp` | Unix time (seconds) at which the delivery was signed. |
| `X-Nodal-Signature` | Hex HMAC-SHA256 of `${timestamp}.${rawBody}` keyed with `WEBHOOK_SECRET`. |
| `X-Nodal-Delivery-Id` | UUID unique to the delivery and identical across its retries — use it to dedupe. |

Receivers should verify the signature over the **raw** request body, reject timestamps outside a tolerance window (300 s by default), and drop delivery ids they have already processed:

```typescript
import { verifyWebhookSignature } from "./backend/webhook";

app.post("/nodal-webhook", express.raw({ type: "application/json" }), (req, res) => {
  const rawBody = req.body.toString("utf8");
  const ok = verifyWebhookSignature(
    rawBody,
    req.header("X-Nodal-Signature") ?? "",
    process.env.WEBHOOK_SECRET!,
    { timestamp: req.header("X-Nodal-Timestamp"), toleranceSec: 300 }
  );
  if (!ok) return res.status(401).end();
  if (seenDeliveryIds.has(req.header("X-Nodal-Delivery-Id"))) return res.status(200).end();
  seenDeliveryIds.add(req.header("X-Nodal-Delivery-Id"));
  // ... handle JSON.parse(rawBody)
  res.status(200).end();
});
```

Without the helper, compute `HMAC-SHA256(secret, timestamp + "." + rawBody)` and compare it to the header in constant time.

**Backward compatibility (one release):** set `WEBHOOK_LEGACY_SIGNATURE=true` to keep signing the body only (`HMAC(rawBody)`, no timestamp) while receivers migrate. Legacy signatures are verified by calling `verifyWebhookSignature(rawBody, sig, secret)` without a `timestamp`; they offer no replay protection and the flag will be removed in the next release.

### Kill Switch

Operators can freeze fund movement during an incident without stopping the process — health checks and read-only tasks (`account_info`, `balance_check`, `soroban_query`, …) keep working.

- `POST /admin/pause` and `POST /admin/resume` on the health server toggle it. Both require `Authorization: Bearer <WEBHOOK_SECRET>` and return `401` when `WEBHOOK_SECRET` is not configured.
- `PAUSED=true` starts the agent paused.
- The paused state is stored in the shared storage backend (SQLite or Postgres, whichever `STORAGE_BACKEND` selects), so a paused agent stays paused across restarts until resumed.
- **Multi-instance sync (#960):** with several instances sharing one store, pausing/resuming one is picked up by the others within `KILL_SWITCH_SYNC_INTERVAL_MS` (default 2s) — each instance polls the shared state on that interval. The instance that issues the pause/resume takes effect immediately for itself.
- While paused, every task that signs and submits a transaction (`VALUE_MOVING_TASK_TYPES` in `backend/agent.ts`) fails with `errorType: "AGENT_PAUSED"`.
- Each pause/resume sends a webhook event: `{ "event": "agent.paused" | "agent.resumed", "paused": boolean, "reason"?: string, "timestamp": string }`.

```bash
curl -X POST -H "Authorization: Bearer $WEBHOOK_SECRET" http://localhost:3000/admin/pause
```

### Human-in-the-Loop Approvals

Value-moving tasks above a configured amount are held as `pending_approval` instead of executing immediately, until an operator decides via `POST /approvals/:id`.

- `APPROVAL_THRESHOLD` sets a single global amount. `APPROVAL_THRESHOLDS` (#953) sets per-asset amounts instead — comma-separated `'CODE:THRESHOLD'` (XLM/native) or `'CODE:ISSUER:THRESHOLD'` (credit assets), e.g. `XLM:5000,USDC:GA5Z…:500` — with `APPROVAL_THRESHOLD` as the fallback for any asset not listed. Comparisons are exact BigInt stroops, never a float parse, so two different assets' amounts are never pooled into one number.
- `GET /approvals` lists pending approvals; `POST /approvals/:id { "decision": "approve" | "deny" }` decides one.
- **Named approvers (#954):** `APPROVER_TOKENS='name:sha256hex,...'` gives each approver their own credential — distinct from `ADMIN_API_TOKEN` — so the token that submits tasks doesn't have to be the one that approves them. The decision is recorded as `decidedBy` (the matched name, or `"admin"` for the shared token) on the approval and in the audit log. Compute a token's hash with e.g. `printf '%s' 'the-raw-token' | sha256sum`.
- **2-of-N consensus (#954):** above `APPROVAL_MULTI_APPROVER_THRESHOLD`, `"approve"` records a vote instead of deciding; the task only executes once `APPROVAL_MIN_APPROVERS` (default 2) *distinct* approvers have voted. `GET /approvals` shows each pending approval's `votes` so far. A single approver may still `"deny"` at any time — consensus is required to move money, not to block it.

```bash
curl -H "Authorization: Bearer $APPROVER_TOKEN" http://localhost:3000/approvals
curl -X POST -H "Authorization: Bearer $APPROVER_TOKEN" -H "Content-Type: application/json" \
  -d '{"decision":"approve"}' http://localhost:3000/approvals/<id>
```

### Alerts

`backend/alerts.ts` routes operator alerts to every configured notifier: `ALERT_WEBHOOK_URL` (raw JSON event), `ALERT_SLACK_WEBHOOK_URL`, `ALERT_DISCORD_WEBHOOK_URL`, or your own `Notifier` / `EmailNotifier` registered with `registerNotifier()`. Delivery is fire-and-forget; a failing notifier is logged and never affects the task that raised the alert.

| Alert `type` | Severity | Raised when |
| --- | --- | --- |
| `spending_threshold` | warning / critical | Spend in the window crosses each `ALERT_SPENDING_THRESHOLDS` fraction (default 80% and 100%), once per window |
| `repeated_failures` | critical | `ALERT_FAILURE_THRESHOLD` consecutive task failures within `ALERT_FAILURE_WINDOW_MS` |
| `breaker_open` | critical | An RPC circuit breaker opens |
| `channel_expired` | warning | An MPP payment channel times out |
| `agent_paused` | critical | The kill switch pauses the agent (`details.reason` when given) |
| `agent_resumed` | warning | The kill switch resumes the agent |
| `approval_pending` | warning | A payment is held for approval (`approvalId`, `taskType`, `amount`, `expiresAt`) |
| `trigger_failed` | critical | A fired trigger's task fails or throws (`triggerId`, `source`, `taskType`, `error`); a task held for approval is not a failure |

Each event raises one alert. `agent_paused`, `agent_resumed`, `approval_pending` and `trigger_failed` are rate limited to `ALERT_RATE_LIMIT_MAX` alerts (default 10) per `ALERT_RATE_LIMIT_WINDOW_MS` (default 60000), per type, and per trigger for `trigger_failed`; alerts over the limit are logged and dropped. A pause or resume synced from another instance (#960) does not alert again; the instance that made the change already did.

### Prometheus Metrics

`GET /metrics` on the health server serves Prometheus text exposition (via `prom-client`, see `backend/metrics.ts`). It always requires `Authorization: Bearer <WEBHOOK_SECRET>` and returns `401` when `WEBHOOK_SECRET` is not configured. Send `Accept: application/json` to get the JSON LLM/spending snapshot instead.

| Metric | Type | Labels | Meaning |
| --- | --- | --- | --- |
| `nodal_tasks_total` | counter | `type`, `status` (`success` \| `failure` \| `rejected`) | Tasks processed |
| `nodal_task_duration_seconds` | histogram | `type` | Task execution latency |
| `nodal_spending_window_total` | gauge | `asset` | Spend inside the rolling `SPENDING_WINDOW_MS` window |
| `nodal_queue_depth` | gauge | — | Tasks waiting for a concurrency slot |
| `nodal_rpc_breaker_state` | gauge | `circuit` | `0` closed, `1` half-open, `2` open |
| `nodal_webhook_failures_total` | counter | — | Webhooks abandoned (non-retryable error or retries exhausted) |
| `nodal_mcp_calls_total` | counter | `tool`, `result` (`success` \| `failure` \| `error` \| `not_found`) | MCP `tools/call` requests; unknown tool names are counted under `tool="unknown"` |
| `nodal_plans_total` | counter | `status` (`generated` \| `failed`) | Planner runs |
| `nodal_trigger_fires_total` | counter | `source`, `result` (`success` \| `failure` \| `pending_approval`) | Trigger task runs |
| `nodal_x402_payments_total` | counter | `result` (`settled` \| `failed`) | x402 payments made by the agent's x402 client |
| `nodal_mpp_channels` | gauge | `status` (`Active` \| `Closed` \| `Disputed` \| `Expired`) | MPP payment channels opened by this process, by current status |

Process metrics (CPU, memory, event-loop lag) are exported with the `nodal_process_` prefix.

```yaml
# prometheus.yml
scrape_configs:
  - job_name: nodal-agent
    authorization:
      credentials: <WEBHOOK_SECRET>
    static_configs:
      - targets: ['localhost:3000']
```

A ready-made Grafana dashboard lives in [`docs/grafana/nodal-dashboard.json`](docs/grafana/nodal-dashboard.json) — import it and pick your Prometheus data source.

### Mainnet Checklist

Before deploying to **Stellar mainnet**, verify the following:

- [ ] **Set `STELLAR_NETWORK=mainnet`** — This enables the mainnet spending cap and enforces HTTPS-only RPC connections.
- [ ] **Set `AGENT_SPENDING_LIMIT` below 10,000** — The limit should reflect your acceptable per-transaction maximum (e.g., `1000` for USD denominations). Values above 10,000 will be rejected on mainnet.
- [ ] **Verify `X402_ASSET_ISSUER`** — Confirm this is the canonical USDC anchor account on mainnet. Misconfiguration sends payments to the wrong issuer.
- [ ] **Leave `X402_ASSET_CONTRACT` unset or check it** — `X402_ASSET_ISSUER` is the classic issuer (`G…`, used for trustlines and classic payments); `X402_ASSET_CONTRACT` is the asset's Stellar Asset Contract (`C…`, used by Soroban transfers and x402 payment requirements). It is derived from the code, issuer and network when unset, and startup fails if an explicit value doesn't match.
- [ ] **Test with `simulateOnly: true` first** — For `soroban_invoke` tasks, set `simulateOnly: true` to dry-run contract logic without broadcasting. This validates gas estimation and state changes in a safe sandbox.

All four checks are enforced at startup via `backend/config.ts` validation and at task dispatch time via `backend/agent.ts` guards.

### Remote Signer Backends

Signing goes through the `Signer` interface in `backend/signers/`. `createSigner()` picks the backend from `SIGNER_BACKEND`:

| `SIGNER_BACKEND` | Signer | Where the key lives |
|---|---|---|
| `local` (default) | `LocalSigner` | In process memory, loaded from `AGENT_SECRET_KEY` or `AGENT_SECRET_KEY_ARN`. |
| `vault` | `VaultTransitSigner` | Inside a HashiCorp Vault transit `ed25519` key. Only the 32-byte transaction hash is sent to Vault; the private key is never exported. |

```typescript
import { createSigner, signTransaction } from "./backend/signers";

const signer = createSigner();
await signTransaction(signer, tx); // signs tx.hash() and attaches the signature
```

`signTransaction()` attaches the signature with `addSignature`, which verifies it against the signer's public key, so a mismatched key fails before submission.

#### HashiCorp Vault transit setup

1. Enable the transit engine and create a non-exportable Ed25519 key:

   ```bash
   vault secrets enable transit
   vault write -f transit/keys/nodal-agent type=ed25519 exportable=false
   ```

2. Create a policy that only allows reading the key's public half and signing with it:

   ```hcl
   # nodal-signer.hcl
   path "transit/keys/nodal-agent" {
     capabilities = ["read"]
   }

   path "transit/sign/nodal-agent" {
     capabilities = ["update"]
   }
   ```

   ```bash
   vault policy write nodal-signer nodal-signer.hcl
   vault token create -policy=nodal-signer -period=24h
   ```

   The token cannot rotate, export, or delete the key, and cannot use any other transit key.

3. Look up the key's Stellar address and fund it. `await createSigner().publicKey()` returns the G-address derived from the Vault public key.

4. Configure the agent:

   ```bash
   SIGNER_BACKEND=vault
   VAULT_ADDR=https://vault.example.com:8200
   VAULT_TRANSIT_KEY=nodal-agent
   # VAULT_TRANSIT_MOUNT=transit   # only if the engine is mounted elsewhere
   VAULT_TOKEN=hvs.xxxxx           # read from the environment, never stored on config
   ```

#### Vault authentication and token renewal

`VAULT_AUTH_METHOD` selects how the signer gets its Vault token:

| `VAULT_AUTH_METHOD` | Settings | Token |
|---|---|---|
| `token` (default) | `VAULT_TOKEN` | Static token. Its TTL is read once with `auth/token/lookup-self`; if it is renewable, it is renewed with `auth/token/renew-self`. |
| `approle` | `VAULT_ROLE_ID`, `VAULT_SECRET_ID_FILE` | Logs in at `auth/<mount>/login` (mount `approle`). |
| `kubernetes` | `VAULT_K8S_ROLE`, `VAULT_K8S_JWT_FILE` (defaults to `/var/run/secrets/kubernetes.io/serviceaccount/token`) | Logs in with the pod's service account JWT (mount `kubernetes`). |

`VAULT_AUTH_MOUNT` overrides the auth mount path for `approle` and `kubernetes`. A token is renewed once two thirds of its TTL have passed, before the next Vault request. A token from a login is replaced by logging in again when it has expired, when renewal fails or is capped by the token's max TTL, or when Vault answers `403`; the failed request is then retried once.

**AppRole login.** Give the role the `nodal-signer` policy from step 2, with a short renewable token TTL:

```bash
vault auth enable approle
vault write auth/approle/role/nodal-agent \
  token_policies=nodal-signer token_ttl=1h token_max_ttl=24h \
  secret_id_ttl=0 secret_id_num_uses=0
vault read -field=role_id auth/approle/role/nodal-agent/role-id
vault write -f -field=secret_id auth/approle/role/nodal-agent/secret-id > /run/secrets/vault-secret-id
```

```bash
SIGNER_BACKEND=vault
VAULT_ADDR=https://vault.example.com:8200
VAULT_TRANSIT_KEY=nodal-agent
VAULT_AUTH_METHOD=approle
VAULT_ROLE_ID=<role_id from above>
VAULT_SECRET_ID_FILE=/run/secrets/vault-secret-id   # read again on every login
# VAULT_AUTH_MOUNT=approle                           # only if mounted elsewhere
```

The secret ID is read from the file, not from the environment, so it can be mounted as a secret and rotated without restarting the agent.

**Kubernetes login.** Bind a Vault role to the agent's service account:

```bash
vault auth enable kubernetes
vault write auth/kubernetes/config kubernetes_host=https://kubernetes.default.svc
vault write auth/kubernetes/role/nodal-agent \
  bound_service_account_names=nodal-agent bound_service_account_namespaces=nodal \
  token_policies=nodal-signer token_ttl=1h token_max_ttl=24h
```

```bash
VAULT_AUTH_METHOD=kubernetes
VAULT_K8S_ROLE=nodal-agent
```

---

## Contributing

We are actively participating in the **Stellar Wave** program! We welcome contributions ranging from bug fixes to new tool modules.

1.  Check our [ROADMAP.md](./ROADMAP.md) and [milestones](https://github.com/Nodal-stellar/Nodal-AI/milestones) to explore upcoming milestones, themes, and feature priorities.
2.  Check the [Issues](https://github.com/Nodal-stellar/Nodal-AI/issues) tab for tickets tagged `good first issue` or `help wanted`.
3.  Follow the [CONTRIBUTING.md](./CONTRIBUTING.md) guide.
4.  Submit a Pull Request and join our community in the next Wave sprint to earn Drips points for your contributions!

---

## Examples

Runnable scripts in `scripts/examples/` demonstrate each `TaskType` with real payloads. Copy `.env.example` to `.env` and fill in your values, then run any script with:

```bash
npx ts-node scripts/examples/<script>.ts
```

For short snippets covering one task each (pay an x402 API, cap spending per asset, require approval, paywall an Express route and more), see the [Cookbook](./docs/cookbook/index.md).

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

Deploys an escrow, creates a payment trigger filtered by asset code and issuer, sends the buyer's payment, and observes the release. `--approval` holds the release until you approve it. Needs `TRIGGER_ALLOW_PAYMENTS=true` and `CONTRACT_WASM_PATH`; see the [walkthrough](./docs/tutorials/trigger-escrow-release.md).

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

---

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

`nodalPaywall` gates whichever route it is mounted on, for any HTTP method:
```typescript
import { nodalPaywall } from './backend/x402/middleware';

app.post('/api/generate', nodalPaywall({ price: '0.01', asset: 'USDC' }), (req, res) => {
  res.json({ result: 'Generated content here' });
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

---

## E2E Tests

End-to-end tests run against the live Stellar testnet (not mocked). They require network access to Friendbot and Soroban RPC.

```bash
npm run test:e2e
```

The E2E suite is excluded from the default `npm run test:ts` / `npm run test:all` runs to keep CI fast. Run it separately before releases or after SDK upgrades.

---

## Contributors

Thanks to everyone who has contributed ([how credit works](./CONTRIBUTING.md#contributor-credit)). If Nodal helps you, please ⭐ the repo.

<!-- ALL-CONTRIBUTORS-LIST:START - Do not remove or modify this section -->
<!-- prettier-ignore-start -->
<!-- markdownlint-disable -->
<table>
  <tbody>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Dami24-hub"><img src="https://avatars.githubusercontent.com/u/212049703?v=4?s=64" width="64px;" alt="Dami24-hub"/><br /><sub><b>Dami24-hub</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Dami24-hub" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Dami24-hub" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Dami24-hub" title="Tests">⚠️</a> <a href="#infra-Dami24-hub" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a> <a href="#security-Dami24-hub" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/godamongstmen897"><img src="https://avatars.githubusercontent.com/u/190714747?v=4?s=64" width="64px;" alt="godamongstmen897"/><br /><sub><b>godamongstmen897</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=godamongstmen897" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=godamongstmen897" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=godamongstmen897" title="Tests">⚠️</a> <a href="#infra-godamongstmen897" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/micmusjnr20"><img src="https://avatars.githubusercontent.com/u/295079080?v=4?s=64" width="64px;" alt="micmusjnr20"/><br /><sub><b>micmusjnr20</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=micmusjnr20" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=micmusjnr20" title="Tests">⚠️</a> <a href="#infra-micmusjnr20" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Yunusabdul38"><img src="https://avatars.githubusercontent.com/u/101453089?v=4?s=64" width="64px;" alt="Yunusabdul38"/><br /><sub><b>Yunusabdul38</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Yunusabdul38" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Yunusabdul38" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Yunusabdul38" title="Tests">⚠️</a> <a href="#infra-Yunusabdul38" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Sundriveauto"><img src="https://avatars.githubusercontent.com/u/270359465?v=4?s=64" width="64px;" alt="Sundriveauto"/><br /><sub><b>Sundriveauto</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Sundriveauto" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Sundriveauto" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Sundriveauto" title="Tests">⚠️</a> <a href="#infra-Sundriveauto" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Fidelis900"><img src="https://avatars.githubusercontent.com/u/203268901?v=4?s=64" width="64px;" alt="Fidelis900"/><br /><sub><b>Fidelis900</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Fidelis900" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Fidelis900" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Fidelis900" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Mystery-CLI"><img src="https://avatars.githubusercontent.com/u/233705094?v=4?s=64" width="64px;" alt="Mystery-CLI"/><br /><sub><b>Mystery-CLI</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Mystery-CLI" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Mystery-CLI" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Mystery-CLI" title="Tests">⚠️</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Froshboss"><img src="https://avatars.githubusercontent.com/u/93735053?v=4?s=64" width="64px;" alt="Froshboss"/><br /><sub><b>Froshboss</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Froshboss" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Froshboss" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Froshboss" title="Tests">⚠️</a> <a href="#infra-Froshboss" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a> <a href="#security-Froshboss" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Grace-CODE-D"><img src="https://avatars.githubusercontent.com/u/270390774?v=4?s=64" width="64px;" alt="Grace-CODE-D"/><br /><sub><b>Grace-CODE-D</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Grace-CODE-D" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Grace-CODE-D" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/martoniel"><img src="https://avatars.githubusercontent.com/u/171092352?v=4?s=64" width="64px;" alt="martoniel"/><br /><sub><b>martoniel</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=martoniel" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=martoniel" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=martoniel" title="Tests">⚠️</a> <a href="#infra-martoniel" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a> <a href="#security-martoniel" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/abdoolbasit374-web"><img src="https://avatars.githubusercontent.com/u/308376724?v=4?s=64" width="64px;" alt="abdoolbasit374-web"/><br /><sub><b>abdoolbasit374-web</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=abdoolbasit374-web" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=abdoolbasit374-web" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=abdoolbasit374-web" title="Tests">⚠️</a> <a href="#infra-abdoolbasit374-web" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/dinmacmd"><img src="https://avatars.githubusercontent.com/u/296145378?v=4?s=64" width="64px;" alt="dinmacmd"/><br /><sub><b>dinmacmd</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=dinmacmd" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=dinmacmd" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=dinmacmd" title="Tests">⚠️</a> <a href="#infra-dinmacmd" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ONEONUORA"><img src="https://avatars.githubusercontent.com/u/108981197?v=4?s=64" width="64px;" alt="ONEONUORA"/><br /><sub><b>ONEONUORA</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ONEONUORA" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ONEONUORA" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ONEONUORA" title="Tests">⚠️</a> <a href="#infra-ONEONUORA" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Abd-Standard"><img src="https://avatars.githubusercontent.com/u/274807531?v=4?s=64" width="64px;" alt="Abd-Standard"/><br /><sub><b>Abd-Standard</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Abd-Standard" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Abd-Standard" title="Tests">⚠️</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/cyfer-codes"><img src="https://avatars.githubusercontent.com/u/328118596?v=4?s=64" width="64px;" alt="cyfer-codes"/><br /><sub><b>cyfer-codes</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cyfer-codes" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cyfer-codes" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cyfer-codes" title="Tests">⚠️</a> <a href="#infra-cyfer-codes" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/cyber-punk112"><img src="https://avatars.githubusercontent.com/u/314919280?v=4?s=64" width="64px;" alt="cyber-punk112"/><br /><sub><b>cyber-punk112</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cyber-punk112" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cyber-punk112" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cyber-punk112" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ScriptedBro"><img src="https://avatars.githubusercontent.com/u/45717428?v=4?s=64" width="64px;" alt="ScriptedBro"/><br /><sub><b>ScriptedBro</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ScriptedBro" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ScriptedBro" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ScriptedBro" title="Tests">⚠️</a> <a href="#infra-ScriptedBro" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ayinde38"><img src="https://avatars.githubusercontent.com/u/236798701?v=4?s=64" width="64px;" alt="ayinde38"/><br /><sub><b>ayinde38</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ayinde38" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ayinde38" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ayinde38" title="Tests">⚠️</a> <a href="#infra-ayinde38" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/GF-Hunter"><img src="https://avatars.githubusercontent.com/u/293572338?v=4?s=64" width="64px;" alt="GF-Hunter"/><br /><sub><b>GF-Hunter</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=GF-Hunter" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=GF-Hunter" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/od-hunter"><img src="https://avatars.githubusercontent.com/u/146340502?v=4?s=64" width="64px;" alt="od-hunter"/><br /><sub><b>od-hunter</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=od-hunter" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=od-hunter" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ussyalfaks"><img src="https://avatars.githubusercontent.com/u/82191216?v=4?s=64" width="64px;" alt="ussyalfaks"/><br /><sub><b>ussyalfaks</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ussyalfaks" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ussyalfaks" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ussyalfaks" title="Tests">⚠️</a> <a href="#infra-ussyalfaks" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Diyaq"><img src="https://avatars.githubusercontent.com/u/278160587?v=4?s=64" width="64px;" alt="Diyaq"/><br /><sub><b>Diyaq</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Diyaq" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Diyaq" title="Documentation">📖</a> <a href="#infra-Diyaq" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Prasiejames"><img src="https://avatars.githubusercontent.com/u/295922996?v=4?s=64" width="64px;" alt="Prasiejames"/><br /><sub><b>Prasiejames</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Prasiejames" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Prasiejames" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/adefemiesther1-debug"><img src="https://avatars.githubusercontent.com/u/275323504?v=4?s=64" width="64px;" alt="adefemiesther1-debug"/><br /><sub><b>adefemiesther1-debug</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=adefemiesther1-debug" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=adefemiesther1-debug" title="Documentation">📖</a> <a href="#infra-adefemiesther1-debug" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a> <a href="#security-adefemiesther1-debug" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/aishatfks"><img src="https://avatars.githubusercontent.com/u/278233618?v=4?s=64" width="64px;" alt="aishatfks"/><br /><sub><b>aishatfks</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=aishatfks" title="Code">💻</a> <a href="#infra-aishatfks" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/haisha-hub"><img src="https://avatars.githubusercontent.com/u/268299722?v=4?s=64" width="64px;" alt="haisha-hub"/><br /><sub><b>haisha-hub</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=haisha-hub" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=haisha-hub" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Ved-viraj"><img src="https://avatars.githubusercontent.com/u/189113777?v=4?s=64" width="64px;" alt="Ved-viraj"/><br /><sub><b>Ved-viraj</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ved-viraj" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ved-viraj" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Akshola00"><img src="https://avatars.githubusercontent.com/u/114211385?v=4?s=64" width="64px;" alt="Akshola00"/><br /><sub><b>Akshola00</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Akshola00" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Akshola00" title="Tests">⚠️</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Ike-Nathan"><img src="https://avatars.githubusercontent.com/u/289829262?v=4?s=64" width="64px;" alt="Ike-Nathan"/><br /><sub><b>Ike-Nathan</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ike-Nathan" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ike-Nathan" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ike-Nathan" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Hexstar-labs"><img src="https://avatars.githubusercontent.com/u/239755240?v=4?s=64" width="64px;" alt="Hexstar-labs"/><br /><sub><b>Hexstar-labs</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hexstar-labs" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hexstar-labs" title="Documentation">📖</a> <a href="#infra-Hexstar-labs" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/GenesisPray"><img src="https://avatars.githubusercontent.com/u/125413943?v=4?s=64" width="64px;" alt="GenesisPray"/><br /><sub><b>GenesisPray</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=GenesisPray" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=GenesisPray" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Eromosele0110"><img src="https://avatars.githubusercontent.com/u/288724896?v=4?s=64" width="64px;" alt="Eromosele0110"/><br /><sub><b>Eromosele0110</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Eromosele0110" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Eromosele0110" title="Tests">⚠️</a> <a href="#security-Eromosele0110" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Emmy6654"><img src="https://avatars.githubusercontent.com/u/160542482?v=4?s=64" width="64px;" alt="Emmy6654"/><br /><sub><b>Emmy6654</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Emmy6654" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Emmy6654" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Busiii-adetiba"><img src="https://avatars.githubusercontent.com/u/304086675?v=4?s=64" width="64px;" alt="Busiii-adetiba"/><br /><sub><b>Busiii-adetiba</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Busiii-adetiba" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Busiii-adetiba" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Busiii-adetiba" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/SYLVIANNORUKA"><img src="https://avatars.githubusercontent.com/u/148219237?v=4?s=64" width="64px;" alt="SYLVIANNORUKA"/><br /><sub><b>SYLVIANNORUKA</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=SYLVIANNORUKA" title="Code">💻</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/kodegreen70"><img src="https://avatars.githubusercontent.com/u/199456720?v=4?s=64" width="64px;" alt="kodegreen70"/><br /><sub><b>kodegreen70</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=kodegreen70" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=kodegreen70" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=kodegreen70" title="Tests">⚠️</a> <a href="#infra-kodegreen70" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/anonfedora"><img src="https://avatars.githubusercontent.com/u/63799805?v=4?s=64" width="64px;" alt="anonfedora"/><br /><sub><b>anonfedora</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=anonfedora" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=anonfedora" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=anonfedora" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/topboy192"><img src="https://avatars.githubusercontent.com/u/295057165?v=4?s=64" width="64px;" alt="topboy192"/><br /><sub><b>topboy192</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=topboy192" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=topboy192" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=topboy192" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Dev-Vik-Tor"><img src="https://avatars.githubusercontent.com/u/238198745?v=4?s=64" width="64px;" alt="Dev-Vik-Tor"/><br /><sub><b>Dev-Vik-Tor</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Dev-Vik-Tor" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Dev-Vik-Tor" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Onomebello"><img src="https://avatars.githubusercontent.com/u/289069936?v=4?s=64" width="64px;" alt="Onomebello"/><br /><sub><b>Onomebello</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Onomebello" title="Documentation">📖</a> <a href="#security-Onomebello" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Nexha-dev"><img src="https://avatars.githubusercontent.com/u/263632097?v=4?s=64" width="64px;" alt="Nexha-dev"/><br /><sub><b>Nexha-dev</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Nexha-dev" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Nexha-dev" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/N-i-xx"><img src="https://avatars.githubusercontent.com/u/277657124?v=4?s=64" width="64px;" alt="N-i-xx"/><br /><sub><b>N-i-xx</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=N-i-xx" title="Documentation">📖</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Lex-Studios"><img src="https://avatars.githubusercontent.com/u/233934133?v=4?s=64" width="64px;" alt="Lex-Studios"/><br /><sub><b>Lex-Studios</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Lex-Studios" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Lex-Studios" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Hydrax117"><img src="https://avatars.githubusercontent.com/u/80526007?v=4?s=64" width="64px;" alt="Hydrax117"/><br /><sub><b>Hydrax117</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hydrax117" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hydrax117" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hydrax117" title="Tests">⚠️</a> <a href="#infra-Hydrax117" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/LELOUCH-Vii"><img src="https://avatars.githubusercontent.com/u/233066743?v=4?s=64" width="64px;" alt="LELOUCH-Vii"/><br /><sub><b>LELOUCH-Vii</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=LELOUCH-Vii" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=LELOUCH-Vii" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/BishopX01"><img src="https://avatars.githubusercontent.com/u/306764072?v=4?s=64" width="64px;" alt="BishopX01"/><br /><sub><b>BishopX01</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=BishopX01" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Amikenzy"><img src="https://avatars.githubusercontent.com/u/105446296?v=4?s=64" width="64px;" alt="Amikenzy"/><br /><sub><b>Amikenzy</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Amikenzy" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ecksbe"><img src="https://avatars.githubusercontent.com/u/216012190?v=4?s=64" width="64px;" alt="ecksbe"/><br /><sub><b>ecksbe</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ecksbe" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ecksbe" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/edwarddavid929-png"><img src="https://avatars.githubusercontent.com/u/287076716?v=4?s=64" width="64px;" alt="edwarddavid929-png"/><br /><sub><b>edwarddavid929-png</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=edwarddavid929-png" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=edwarddavid929-png" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=edwarddavid929-png" title="Tests">⚠️</a> <a href="#infra-edwarddavid929-png" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/favvy0217"><img src="https://avatars.githubusercontent.com/u/269580114?v=4?s=64" width="64px;" alt="favvy0217"/><br /><sub><b>favvy0217</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=favvy0217" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/gloriaelishahabu"><img src="https://avatars.githubusercontent.com/u/267525048?v=4?s=64" width="64px;" alt="gloriaelishahabu"/><br /><sub><b>gloriaelishahabu</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=gloriaelishahabu" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/graceuvala-collab"><img src="https://avatars.githubusercontent.com/u/309415477?v=4?s=64" width="64px;" alt="graceuvala-collab"/><br /><sub><b>graceuvala-collab</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=graceuvala-collab" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=graceuvala-collab" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=graceuvala-collab" title="Tests">⚠️</a> <a href="#infra-graceuvala-collab" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ibrahimMaryam-tech"><img src="https://avatars.githubusercontent.com/u/321342824?v=4?s=64" width="64px;" alt="ibrahimMaryam-tech"/><br /><sub><b>ibrahimMaryam-tech</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ibrahimMaryam-tech" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ibrahimMaryam-tech" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ibrahimMaryam-tech" title="Tests">⚠️</a> <a href="#infra-ibrahimMaryam-tech" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/jeorgei"><img src="https://avatars.githubusercontent.com/u/229600378?v=4?s=64" width="64px;" alt="jeorgei"/><br /><sub><b>jeorgei</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=jeorgei" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/peace-cyber09"><img src="https://avatars.githubusercontent.com/u/289277189?v=4?s=64" width="64px;" alt="peace-cyber09"/><br /><sub><b>peace-cyber09</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=peace-cyber09" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=peace-cyber09" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=peace-cyber09" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/aishaahmed3470-arch"><img src="https://avatars.githubusercontent.com/u/321077787?v=4?s=64" width="64px;" alt="aishaahmed3470-arch"/><br /><sub><b>aishaahmed3470-arch</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=aishaahmed3470-arch" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=aishaahmed3470-arch" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=aishaahmed3470-arch" title="Tests">⚠️</a> <a href="#security-aishaahmed3470-arch" title="Security">🛡️</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ibrahimchokko"><img src="https://avatars.githubusercontent.com/u/67779715?v=4?s=64" width="64px;" alt="ibrahimchokko"/><br /><sub><b>ibrahimchokko</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ibrahimchokko" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ibrahimchokko" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/DahNoble"><img src="https://avatars.githubusercontent.com/u/177068614?v=4?s=64" width="64px;" alt="DahNoble"/><br /><sub><b>DahNoble</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=DahNoble" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=DahNoble" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=DahNoble" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Darkdruce"><img src="https://avatars.githubusercontent.com/u/266139813?v=4?s=64" width="64px;" alt="Darkdruce"/><br /><sub><b>Darkdruce</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Darkdruce" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Darkdruce" title="Tests">⚠️</a> <a href="#infra-Darkdruce" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Ella-sly"><img src="https://avatars.githubusercontent.com/u/199022308?v=4?s=64" width="64px;" alt="Ella-sly"/><br /><sub><b>Ella-sly</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ella-sly" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ella-sly" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/0xdevmes"><img src="https://avatars.githubusercontent.com/u/246840786?v=4?s=64" width="64px;" alt="0xdevmes"/><br /><sub><b>0xdevmes</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=0xdevmes" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=0xdevmes" title="Documentation">📖</a> <a href="#infra-0xdevmes" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/GreatShinro"><img src="https://avatars.githubusercontent.com/u/199158476?v=4?s=64" width="64px;" alt="GreatShinro"/><br /><sub><b>GreatShinro</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=GreatShinro" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=GreatShinro" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Emmyt24"><img src="https://avatars.githubusercontent.com/u/65298603?v=4?s=64" width="64px;" alt="Emmyt24"/><br /><sub><b>Emmyt24</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Emmyt24" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Emmyt24" title="Tests">⚠️</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Lost-Z"><img src="https://avatars.githubusercontent.com/u/296863431?v=4?s=64" width="64px;" alt="Lost-Z"/><br /><sub><b>Lost-Z</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Lost-Z" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Lost-Z" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Lost-Z" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/N-thnI"><img src="https://avatars.githubusercontent.com/u/259337249?v=4?s=64" width="64px;" alt="N-thnI"/><br /><sub><b>N-thnI</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=N-thnI" title="Documentation">📖</a> <a href="#infra-N-thnI" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/nuem-dev"><img src="https://avatars.githubusercontent.com/u/84929587?v=4?s=64" width="64px;" alt="nuem-dev"/><br /><sub><b>nuem-dev</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=nuem-dev" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=nuem-dev" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/amandasmyths"><img src="https://avatars.githubusercontent.com/u/286155405?v=4?s=64" width="64px;" alt="amandasmyths"/><br /><sub><b>amandasmyths</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=amandasmyths" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=amandasmyths" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=amandasmyths" title="Tests">⚠️</a> <a href="#infra-amandasmyths" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/cokehill-litpage"><img src="https://avatars.githubusercontent.com/u/332770495?v=4?s=64" width="64px;" alt="cokehill-litpage"/><br /><sub><b>cokehill-litpage</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cokehill-litpage" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/chidii"><img src="https://avatars.githubusercontent.com/u/20144101?v=4?s=64" width="64px;" alt="chidii"/><br /><sub><b>chidii</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=chidii" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=chidii" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/dark-sarge"><img src="https://avatars.githubusercontent.com/u/288871846?v=4?s=64" width="64px;" alt="dark-sarge"/><br /><sub><b>dark-sarge</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=dark-sarge" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=dark-sarge" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=dark-sarge" title="Tests">⚠️</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/egwujiohaifesinachiperpetual-max"><img src="https://avatars.githubusercontent.com/u/288062934?v=4?s=64" width="64px;" alt="egwujiohaifesinachiperpetual-max"/><br /><sub><b>egwujiohaifesinachiperpetual-max</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=egwujiohaifesinachiperpetual-max" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Ehonrie"><img src="https://avatars.githubusercontent.com/u/126085304?v=4?s=64" width="64px;" alt="Ehonrie"/><br /><sub><b>Ehonrie</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Ehonrie" title="Documentation">📖</a> <a href="#security-Ehonrie" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Hovibby"><img src="https://avatars.githubusercontent.com/u/222795879?v=4?s=64" width="64px;" alt="Hovibby"/><br /><sub><b>Hovibby</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hovibby" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hovibby" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Hovibby" title="Tests">⚠️</a> <a href="#security-Hovibby" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/faith3310"><img src="https://avatars.githubusercontent.com/u/268351585?v=4?s=64" width="64px;" alt="faith3310"/><br /><sub><b>faith3310</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=faith3310" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/fati-Onchain"><img src="https://avatars.githubusercontent.com/u/226070755?v=4?s=64" width="64px;" alt="fati-Onchain"/><br /><sub><b>fati-Onchain</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=fati-Onchain" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=fati-Onchain" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=fati-Onchain" title="Tests">⚠️</a> <a href="#infra-fati-Onchain" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/kingksjo"><img src="https://avatars.githubusercontent.com/u/121252722?v=4?s=64" width="64px;" alt="kingksjo"/><br /><sub><b>kingksjo</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=kingksjo" title="Documentation">📖</a> <a href="#security-kingksjo" title="Security">🛡️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/nafiisatu"><img src="https://avatars.githubusercontent.com/u/295082081?v=4?s=64" width="64px;" alt="nafiisatu"/><br /><sub><b>nafiisatu</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=nafiisatu" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=nafiisatu" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=nafiisatu" title="Tests">⚠️</a> <a href="#infra-nafiisatu" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/nissinanlung"><img src="https://avatars.githubusercontent.com/u/269563815?v=4?s=64" width="64px;" alt="nissinanlung"/><br /><sub><b>nissinanlung</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=nissinanlung" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/okonkwofreeman001"><img src="https://avatars.githubusercontent.com/u/320952856?v=4?s=64" width="64px;" alt="okonkwofreeman001"/><br /><sub><b>okonkwofreeman001</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=okonkwofreeman001" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=okonkwofreeman001" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=okonkwofreeman001" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/petermuazu"><img src="https://avatars.githubusercontent.com/u/307931926?v=4?s=64" width="64px;" alt="petermuazu"/><br /><sub><b>petermuazu</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=petermuazu" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/timo126"><img src="https://avatars.githubusercontent.com/u/318179432?v=4?s=64" width="64px;" alt="timo126"/><br /><sub><b>timo126</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=timo126" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=timo126" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/villadel"><img src="https://avatars.githubusercontent.com/u/287624632?v=4?s=64" width="64px;" alt="villadel"/><br /><sub><b>villadel</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=villadel" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=villadel" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/cathy4455"><img src="https://avatars.githubusercontent.com/u/306830322?v=4?s=64" width="64px;" alt="cathy4455"/><br /><sub><b>cathy4455</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cathy4455" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=cathy4455" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/augustinemartins"><img src="https://avatars.githubusercontent.com/u/295064775?v=4?s=64" width="64px;" alt="augustinemartins"/><br /><sub><b>augustinemartins</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=augustinemartins" title="Code">💻</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Xoulomon"><img src="https://avatars.githubusercontent.com/u/75281652?v=4?s=64" width="64px;" alt="Xoulomon"/><br /><sub><b>Xoulomon</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Xoulomon" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Xoulomon" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/topsonDev"><img src="https://avatars.githubusercontent.com/u/275107762?v=4?s=64" width="64px;" alt="topsonDev"/><br /><sub><b>topsonDev</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=topsonDev" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=topsonDev" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=topsonDev" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/temma02"><img src="https://avatars.githubusercontent.com/u/261654448?v=4?s=64" width="64px;" alt="temma02"/><br /><sub><b>temma02</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=temma02" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=temma02" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=temma02" title="Tests">⚠️</a> <a href="#infra-temma02" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Smithis"><img src="https://avatars.githubusercontent.com/u/88709267?v=4?s=64" width="64px;" alt="Smithis"/><br /><sub><b>Smithis</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Smithis" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Smithis" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/OSEH-svg"><img src="https://avatars.githubusercontent.com/u/80393604?v=4?s=64" width="64px;" alt="OSEH-svg"/><br /><sub><b>OSEH-svg</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=OSEH-svg" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=OSEH-svg" title="Documentation">📖</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=OSEH-svg" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Niffy03"><img src="https://avatars.githubusercontent.com/u/168998001?v=4?s=64" width="64px;" alt="Niffy03"/><br /><sub><b>Niffy03</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Niffy03" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Niffy03" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Bigdaddyobamo"><img src="https://avatars.githubusercontent.com/u/199991254?v=4?s=64" width="64px;" alt="Bigdaddyobamo"/><br /><sub><b>Bigdaddyobamo</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Bigdaddyobamo" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Bigdaddyobamo" title="Documentation">📖</a> <a href="#infra-Bigdaddyobamo" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a></td>
    </tr>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/lekescrew22"><img src="https://avatars.githubusercontent.com/u/288238837?v=4?s=64" width="64px;" alt="lekescrew22"/><br /><sub><b>lekescrew22</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=lekescrew22" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Kappa16"><img src="https://avatars.githubusercontent.com/u/186670570?v=4?s=64" width="64px;" alt="Kappa16"/><br /><sub><b>Kappa16</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Kappa16" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Kappa16" title="Tests">⚠️</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/Enard52"><img src="https://avatars.githubusercontent.com/u/223665159?v=4?s=64" width="64px;" alt="Enard52"/><br /><sub><b>Enard52</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=Enard52" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/EmmyKay0026"><img src="https://avatars.githubusercontent.com/u/104263555?v=4?s=64" width="64px;" alt="EmmyKay0026"/><br /><sub><b>EmmyKay0026</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=EmmyKay0026" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/ebenbuilds-dev"><img src="https://avatars.githubusercontent.com/u/305728571?v=4?s=64" width="64px;" alt="ebenbuilds-dev"/><br /><sub><b>ebenbuilds-dev</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=ebenbuilds-dev" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/thtyohile-oss"><img src="https://avatars.githubusercontent.com/u/294755127?v=4?s=64" width="64px;" alt="thtyohile-oss"/><br /><sub><b>thtyohile-oss</b></sub></a><br /><a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=thtyohile-oss" title="Code">💻</a> <a href="https://github.com/Nodal-stellar/Nodal-AI/commits?author=thtyohile-oss" title="Tests">⚠️</a></td>
    </tr>
  </tbody>
</table>

<!-- markdownlint-restore -->
<!-- prettier-ignore-end -->

<!-- ALL-CONTRIBUTORS-LIST:END -->

---

## License

Released under the [MIT License](LICENSE).

---

_Built for the Stellar ecosystem by [Dami24-hub]._

---

## API Reference

### PayFiAgent

The primary integration surface for developers. Dispatch tasks to the agent via `run()` or `runSequence()`.

| Method | Input | Output | Description |
|--------|-------|--------|-------------|
| `run(task)` | `AgentTask` | `Promise<AgentResult>` | Execute a single task. Routes to the appropriate tool based on task type. |
| `runSequence(tasks)` | `AgentTask[]` | `Promise<AgentResult[]>` | Execute an ordered list of tasks sequentially, stopping on first failure. |
| `destroy()` | — | `void` | Detach all event listeners and release resources. Call when decommissioning the agent. |

### TaskType

```typescript
type TaskType = BuiltinTaskType | (string & Record<never, never>); // built-ins below, or a tool added with registerTool()
```

Each value below is a `BuiltinTaskType` wired into `PayFiAgent.run()` in `backend/agent.ts` (`tests/docs_sync.test.ts` fails if this table drifts from it). Any unrecognised type throws `"Unknown task type: <value>"` immediately at dispatch time.

| Value | Tool | Description |
|-------|------|-------------|
| `stellar_payment` | `StellarPaymentTool` | Submit a native XLM or custom Stellar asset payment via Horizon. Enforces the per-transaction `AGENT_SPENDING_LIMIT` and the mainnet spending cap before execution. |
| `soroban_invoke` | `SorobanInvokeTool` | Invoke any Soroban smart contract function. Always runs a mandatory simulation pass via Soroban RPC before broadcast; set `simulateOnly: true` for a dry-run that skips submission. |
| `x402_respond` | `X402PaymentTool` | Respond to an [x402](https://github.com/x402-foundation/x402) `402 Payment Required` challenge. Validates the challenge schema, enforces spending limits, delegates to `StellarPaymentTool`, and returns an `X402PaymentProof`. |
| `path_payment` | `PathPaymentTool` | Cross-asset path payment (strict send) routed through the Stellar DEX. |
| `fee_bump` | `FeeBumpTool` | Wrap an existing transaction in a fee-bump envelope for a sponsored retry. |
| `account_info` | `AccountInfoTool` | Fetch the agent's account balances, sequence number, and trustlines from Horizon. |
| `soroban_query` | `SorobanQueryTool` | Read-only Soroban contract state inspection. Always simulates, never broadcasts. |
| `change_trust` | `TrustlineTool` | Add or remove a custom asset trustline on the agent's account. |
| `multisig_payment` | `MultiSigPaymentTool` | Build M-of-N multisig payment transactions. Returns `unsignedXDR` until enough signatures are collected, then submits. |
| `batch_payment` | `BatchPaymentTool` | Submit up to 100 payments in a single atomic transaction envelope. Aggregate spending limit enforced. |
| `balance_check` | `BalanceCheckTool` | Query asset balances for any Stellar account (not just the agent). Read-only. |
| `dex_offer` | `DexOfferTool` | Create, update, or delete a manage-sell offer on the Stellar DEX. |
| `liquidity_pool` | `LiquidityPoolTool` | Interact with Stellar AMM liquidity pools (deposit, withdraw, query). |
| `stellar_toml` | `StellarTomlTool` | Fetch and parse a domain's SEP-1 `stellar.toml`. |
| `data_entry` | `DataEntryTool` | Set, delete, or read key-value data entries on an account. |
| `sequence_number` | `SequenceNumberTool` | Fetch or bump the agent's current sequence number. |
| `sponsored_account` | `SponsoredAccountTool` | Create a new Stellar account with sponsored reserves. |
| `anchor_quote` | `AnchorQuoteTool` | Fetch an SEP-38 quote from an anchor for asset conversion. |
| `nano_payment` | `NanoPaymentTool` | Send a feeless Nano micro-payment (raw units). |
| `soroban_deploy` | `SorobanDeployTool` | Upload WASM bytecode and instantiate Soroban smart contracts. |
| `swap` | `SwapTool` | Perform atomic DEX asset swaps via strict-send path payments, with a slippage bound. |
| `account_history` | `AccountHistoryTool` | Fetch paginated payment history for a Stellar account. Read-only. |
| `set_options` | `SetOptionsTool` | Manage account flags, thresholds, signers, and home domain via the `setOptions` operation. |
| `soroban_event_query` | `SorobanEventIndexerTool` | Query historical Soroban contract events by ledger range and topic filters. Read-only. |
| `stellar_identity_auth` | `StellarIdentityTool` | Perform SEP-10 Web Auth challenge-response authentication with an anchor and obtain a JWT. |
| `friendbot` | `FriendBotTool` | Request test account funding on testnet or futurenet via Friendbot. Not available on mainnet. |
| `ledger_info` | `LedgerInfoTool` | Fetch the latest ledger sequence and protocol version from Soroban RPC. Cached for 6 seconds unless `forceRefresh: true`. Read-only. |
| `network_status` | `NetworkStatusTool` | Check health and latency of the configured Horizon and Soroban RPC endpoints. Read-only. |
| `offer_book` | `OfferBookTool` | Query the Stellar DEX order book for an asset pair and return bids, asks, and the top-of-book spread. Read-only. |
| `cross_border_payment` | `CrossBorderPaymentTool` | SEP-31 payment as the sending anchor: SEP-12 KYC for sender and receiver, optional SEP-38 firm quote, SEP-31 transaction, then the on-chain payment with the anchor's memo. Spending limit enforced. |
| `soroban_storage` | `SorobanStorageTool` | Read a Soroban contract's storage entry (`persistent`, `temporary`, or `instance`) and return the decoded value. Read-only. |
| `claimable_balance` | `ClaimableBalanceTool` | Create a Stellar claimable balance for one or more claimants, or claim one the agent is entitled to. Spending limit enforced on create. |

> **Standalone use:** read-only tools such as `BalanceCheckTool` (`backend/tools/BalanceCheckTool.ts`) and `SorobanQueryTool` (`backend/tools/SorobanQueryTool.ts`) can also be imported and used directly, outside the agent task loop, when you only need a query.

### AgentTask

- **Safe spending controls:** per-asset rolling limits, a mainnet cap, human approval and a kill switch for agent tasks. Direct `fetchPaid()` x402 calls enforce spending limits only ([details](./docs/reference/operations.md)).
- **Agent payments:** x402 buyer and seller, plus MPP Charge ([details](./docs/reference/protocols.md)).
- **MCP-ready:** expose the agent's tools to Claude Desktop, Cursor and other MCP clients ([guide](./docs/guide/mcp.md)).

## Quickstart

Needs Node.js 22+ and Git. Use a testnet key only.

```bash
git clone https://github.com/Nodal-stellar/Nodal-AI.git
cd Nodal-AI
npm install --legacy-peer-deps
npm run setup                               # writes .env (choose testnet)
npx -y tsx scripts/examples/check_balance.ts
```

Create and fund a testnet key in [Stellar Lab](https://lab.stellar.org/account/create).

## Documentation

| Topic | Where |
|---|---|
| Documentation site | [https://nodal-stellar.github.io/Nodal-AI](https://nodal-stellar.github.io/Nodal-AI/) |
| Setup, Docker, testing | [Setup](./docs/reference/setup.md) |
| Limits, approvals, kill switch, mainnet checklist | [Security and operations](./docs/reference/operations.md) |
| x402, MPP, SEP-31 | [Payment protocols](./docs/reference/protocols.md) |
| Runnable examples | [Examples](./docs/reference/examples.md) |
| Nodal vs other agent kits | [Comparison](./docs/guide/comparison.md) |
| Design and terms | [Architecture](./ARCHITECTURE.md), [Glossary](./GLOSSARY.md) |

## AI & Automation

Features that let an AI client, an LLM, or an on-chain event drive the agent. Each links to a full guide. Read [AI Payment Safety](./docs/guide/ai-safety.md) before you enable payments on any of them.

| Feature | Status | Guide |
|---|---|---|
| [MCP server](#mcp-server) | 🧪 Experimental | [docs/guide/mcp.md](./docs/guide/mcp.md), [client tutorial](./docs/tutorials/mcp-client.md) |
| [Triggers](#triggers) | 🧪 Experimental | [docs/guide/triggers.md](./docs/guide/triggers.md), [escrow walkthrough](./docs/tutorials/trigger-escrow-release.md) |
| [Natural-language planning](#natural-language-planning) | 🧪 Experimental | [docs/guide/planning.md](./docs/guide/planning.md) |
| [Approval decisions](#approval-decisions) | Available | [docs/guide/approvals.md](./docs/guide/approvals.md) |
| [MPP Charge](./docs/reference/protocols.md#mpp-charge-facilitator-free-payments) | Available (client) | [docs/guide/mpp.md](./docs/guide/mpp.md) |
| [MPP Session](./docs/reference/protocols.md#mpp-session) | 🧪 Prototype, moves no funds | [docs/guide/mpp.md](./docs/guide/mpp.md#session) |

### MCP Server

> 🧪 **Experimental.** Start on testnet with payments off and the kill switch on, as below.

Expose agent tools to Claude Desktop, Cursor, and other MCP clients.

```bash
npm run build
node dist/backend/mcp/index.js
```

```json
{
  "mcpServers": {
    "nodal-ai": {
      "command": "node",
      "args": ["/absolute/path/to/Nodal-AI/dist/backend/mcp/index.js"],
      "env": {
        "MCP_ALLOW_PAYMENTS": "false",
        "PAUSED": "true",
        "STELLAR_NETWORK": "testnet",
        "HORIZON_URL": "https://horizon-testnet.stellar.org",
        "SOROBAN_RPC_URL": "https://soroban-testnet.stellar.org",
        "AGENT_SECRET_KEY": "S...",
        "X402_ASSET_ISSUER": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
      }
    }
  }
}
```

Config: `MCP_TRANSPORT`, `MCP_ALLOW_PAYMENTS`, `MCP_PORT`, `MCP_HOST`, `MCP_API_TOKEN`, `MCP_MAX_BODY_BYTES`. [Guide](./docs/guide/mcp.md) · [Client tutorial](./docs/tutorials/mcp-client.md)

### Triggers

> 🧪 **Experimental.** A library API; the agent process does not start triggers itself.

Run a task when a payment arrives. Always filter by issuer as well as asset code.

```typescript
import { PayFiAgent } from "./backend/agent";
import { TriggerManager } from "./backend/triggers";

const manager = new TriggerManager(new PayFiAgent());
await manager.createTrigger({
  source: "payment",
  filter: {
    assetCode: "USDC",
    assetIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    minAmount: "25",
  },
  task: {
    type: "stellar_payment",
    payload: { destination: "G...", amount: "1" },
    requireApproval: true,
  },
});
```

Config: `TRIGGER_ALLOW_PAYMENTS`, `TRIGGER_EVENTS_RETENTION_MS`, `CONTRACT_EVENT_POLL_MS`. [Guide](./docs/guide/triggers.md) · [Escrow release walkthrough](./docs/tutorials/trigger-escrow-release.md)

### Natural-Language Planning

> 🧪 **Experimental.** LLM plans contain read-only steps only; value-moving steps are discarded.

Plan, show the summary, then execute. Without `confirm`, a plan runs immediately.

```typescript
import { PayFiAgent } from "./backend/agent";
import { createPlan, executePlan } from "./backend/executor";
import { Planner } from "./backend/planner";

const agent = new PayFiAgent();
const readPlan = await new Planner(agent).plan("Show my balances");

const payPlan = createPlan([
  { type: "stellar_payment", payload: { destination: "G...", amount: "5" } },
]);
const { status, results } = await executePlan(agent, payPlan, {
  confirm: async (summary) => askOperator(summary), // your prompt; resolve true to proceed
});
```

Config: `LLM_ENDPOINT`, `LLM_MODEL`, `LLM_API_KEY`. [Guide](./docs/guide/planning.md)

### Approval Decisions

A value-moving task is checked in this order: kill switch, destination policy, approval, spending limit. `requireApproval: true` holds a task whatever its amount; otherwise `APPROVAL_THRESHOLD` decides. An approved task goes through every other check again, so an approval cannot override a limit.

```typescript
const held = await agent.run({
  type: "stellar_payment",
  payload: { destination: "G...", amount: "5" },
  requireApproval: true,
});
const { approvalId } = held.data as { approvalId: string };
await agent.approve(approvalId, "alice"); // or agent.deny(approvalId, "alice")
```

Config: `APPROVAL_THRESHOLD`, `APPROVAL_THRESHOLDS`, `APPROVAL_TTL_MS`, `ADMIN_API_TOKEN`. [Guide](./docs/guide/approvals.md) · [HTTP API](./docs/reference/operations.md#human-in-the-loop-approvals)

---

## API Reference

### PayFiAgent

The primary integration surface for developers. Dispatch tasks to the agent via `run()` or `runSequence()`.

| Method | Input | Output | Description |
|--------|-------|--------|-------------|
| `run(task)` | `AgentTask` | `Promise<AgentResult>` | Execute a single task. Routes to the appropriate tool based on task type. |
| `runSequence(tasks)` | `AgentTask[]` | `Promise<AgentResult[]>` | Execute an ordered list of tasks sequentially, stopping on first failure. |
| `destroy()` | — | `void` | Detach all event listeners and release resources. Call when decommissioning the agent. |

### TaskType

```typescript
type TaskType = BuiltinTaskType | (string & Record<never, never>); // built-ins below, or a tool added with registerTool()
```

Each value below is a `BuiltinTaskType` wired into `PayFiAgent.run()` in `backend/agent.ts` (`tests/docs_sync.test.ts` fails if this table drifts from it). Any unrecognised type throws `"Unknown task type: <value>"` immediately at dispatch time.

| Value | Tool | Description |
|-------|------|-------------|
| `stellar_payment` | `StellarPaymentTool` | Submit a native XLM or custom Stellar asset payment via Horizon. Enforces the per-transaction `AGENT_SPENDING_LIMIT` and the mainnet spending cap before execution. |
| `soroban_invoke` | `SorobanInvokeTool` | Invoke any Soroban smart contract function. Always runs a mandatory simulation pass via Soroban RPC before broadcast; set `simulateOnly: true` for a dry-run that skips submission. |
| `x402_respond` | `X402PaymentTool` | Respond to an [x402](https://github.com/x402-foundation/x402) `402 Payment Required` challenge. Validates the challenge schema, enforces spending limits, delegates to `StellarPaymentTool`, and returns an `X402PaymentProof`. |
| `path_payment` | `PathPaymentTool` | Cross-asset path payment (strict send) routed through the Stellar DEX. |
| `fee_bump` | `FeeBumpTool` | Wrap an existing transaction in a fee-bump envelope for a sponsored retry. |
| `account_info` | `AccountInfoTool` | Fetch the agent's account balances, sequence number, and trustlines from Horizon. |
| `soroban_query` | `SorobanQueryTool` | Read-only Soroban contract state inspection. Always simulates, never broadcasts. |
| `change_trust` | `TrustlineTool` | Add or remove a custom asset trustline on the agent's account. |
| `multisig_payment` | `MultiSigPaymentTool` | Build M-of-N multisig payment transactions. Returns `unsignedXDR` until enough signatures are collected, then submits. |
| `batch_payment` | `BatchPaymentTool` | Submit up to 100 payments in a single atomic transaction envelope. Aggregate spending limit enforced. |
| `balance_check` | `BalanceCheckTool` | Query asset balances for any Stellar account (not just the agent). Read-only. |
| `dex_offer` | `DexOfferTool` | Create, update, or delete a manage-sell offer on the Stellar DEX. |
| `liquidity_pool` | `LiquidityPoolTool` | Interact with Stellar AMM liquidity pools (deposit, withdraw, query). |
| `stellar_toml` | `StellarTomlTool` | Fetch and parse a domain's SEP-1 `stellar.toml`. |
| `data_entry` | `DataEntryTool` | Set, delete, or read key-value data entries on an account. |
| `sequence_number` | `SequenceNumberTool` | Fetch or bump the agent's current sequence number. |
| `sponsored_account` | `SponsoredAccountTool` | Create a new Stellar account with sponsored reserves. |
| `anchor_quote` | `AnchorQuoteTool` | Fetch an SEP-38 quote from an anchor for asset conversion. |
| `nano_payment` | `NanoPaymentTool` | Send a feeless Nano micro-payment (raw units). |
| `soroban_deploy` | `SorobanDeployTool` | Upload WASM bytecode and instantiate Soroban smart contracts. |
| `swap` | `SwapTool` | Perform atomic DEX asset swaps via strict-send path payments, with a slippage bound. |
| `account_history` | `AccountHistoryTool` | Fetch paginated payment history for a Stellar account. Read-only. |
| `set_options` | `SetOptionsTool` | Manage account flags, thresholds, signers, and home domain via the `setOptions` operation. |
| `soroban_event_query` | `SorobanEventIndexerTool` | Query historical Soroban contract events by ledger range and topic filters. Read-only. |
| `stellar_identity_auth` | `StellarIdentityTool` | Perform SEP-10 Web Auth challenge-response authentication with an anchor and obtain a JWT. |
| `friendbot` | `FriendBotTool` | Request test account funding on testnet or futurenet via Friendbot. Not available on mainnet. |
| `ledger_info` | `LedgerInfoTool` | Fetch the latest ledger sequence and protocol version from Soroban RPC. Cached for 6 seconds unless `forceRefresh: true`. Read-only. |
| `network_status` | `NetworkStatusTool` | Check health and latency of the configured Horizon and Soroban RPC endpoints. Read-only. |
| `offer_book` | `OfferBookTool` | Query the Stellar DEX order book for an asset pair and return bids, asks, and the top-of-book spread. Read-only. |
| `cross_border_payment` | `CrossBorderPaymentTool` | SEP-31 payment as the sending anchor: SEP-12 KYC for sender and receiver, optional SEP-38 firm quote, SEP-31 transaction, then the on-chain payment with the anchor's memo. Spending limit enforced. |
| `soroban_storage` | `SorobanStorageTool` | Read a Soroban contract's storage entry (`persistent`, `temporary`, or `instance`) and return the decoded value. Read-only. |
| `claimable_balance` | `ClaimableBalanceTool` | Create a Stellar claimable balance for one or more claimants, or claim one the agent is entitled to. Spending limit enforced on create. |

> **Standalone use:** read-only tools such as `BalanceCheckTool` (`backend/tools/BalanceCheckTool.ts`) and `SorobanQueryTool` (`backend/tools/SorobanQueryTool.ts`) can also be imported and used directly, outside the agent task loop, when you only need a query.

### AgentTask

```typescript
interface AgentTask {
  type: TaskType;
  payload: unknown;
}
```

Input wrapper for task dispatch. The `payload` shape depends on `type`:
- `stellar_payment`: `{ destination: string; amount: string; assetCode?: string; assetIssuer?: string; memo?: string }` (`destination` may be a G-address, a muxed M-address, or a federation address `name*domain.com`; a federation-required memo is attached automatically)
- `soroban_invoke`: `{ contractId: string; method: string; args: SorobanValue[]; simulateOnly?: boolean; ... }`
- `x402_respond`: `{ resource: string; amount: string; assetCode?: string; assetIssuer?: string; payTo: string; nonce: string; expiresAt: string }`
- `change_trust`: `{ assetCode: string; assetIssuer: string; action: "add" | "remove"; limit?: string }`
- `batch_payment`: `{ payments: PaymentInput[] }` (max 100 payments; aggregate spending limit enforced)
- `multisig_payment`: `{ destination: string; amount: string; assetCode?: string; assetIssuer?: string; memo?: string; additionalSigners: string[]; minSignatures: number; signatures?: string[] }`
- `dex_offer`: `{ action: "create" | "update" | "delete"; selling: Asset; buying: Asset; amount: string; price: string; offerId?: string | number }`
- `path_payment`: `{ destination: string; sendAsset: Asset; sendAmount: string; destAsset: Asset; destMinAmount?: string; maxSlippageBps?: number; path?: Asset[]; ... }` (omit `path`/`destMinAmount` to discover the best path and derive `destMinAmount` from its quote less `maxSlippageBps`, 0–1000, default 50)
- `fee_bump`: `{ innerTx: string; feeAccount: string; maxFee: string }`
- `account_info`: `{ publicKey?: string }`
- `balance_check`: `{ assetCode: string; assetIssuer?: string; publicKey?: string }`
- `soroban_query`: `{ contractId: string; method: string; args: SorobanValue[] }`
- `ledger_info`: `{ forceRefresh?: boolean }`
- `network_status`: no payload fields (pass `{}`)
- `offer_book`: `{ sellingAsset: string | { code: string; issuer?: string }; buyingAsset: string | { code: string; issuer?: string }; limit?: number }` (string assets are `"XLM"`, `"native"` or `"CODE:ISSUER"`; `limit` is 1–200)
- `soroban_storage`: `{ contractId: string; keys: unknown[]; durability?: "persistent" | "temporary" | "instance" }` (exactly one key; `durability` defaults to `"persistent"`)
- `claimable_balance`: `{ action: "create"; assetCode: string; assetIssuer?: string; amount: string; claimants: { destination: string; predicate?: ClaimPredicate }[] } | { action: "claim"; balanceId: string }` (spending limit enforced on `create`; `claim` verifies the agent is a listed claimant before submitting)
- `swap`: `{ sellAsset: { code: string; issuer?: string }; buyAsset: { code: string; issuer?: string }; sellAmount: string; maxSlippagePct: number }` (`maxSlippagePct` is 0–100)
- `account_history`: `{ publicKey?: string; limit?: number; cursor?: string; assetCode?: string }` (`limit` is 1–200, default 10, and counts *matching* payments after non-`payment` operations and the `assetCode` filter are dropped; the tool pages through Horizon to fill it, up to 5 pages per call. The result adds `pagesFetched` and `pageLimitReached` — when `pageLimitReached` is true, fewer than `limit` records does not mean history is exhausted; continue from `nextCursor`)
- `soroban_deploy`: `{ action: "upload" | "deploy"; wasm?: Buffer | string; wasmBuffer?: Buffer | string }` or `{ action: "instantiate"; wasmHash: string }` — `upload`/`deploy` require WASM bytes (a `Buffer`, file path, hex or base64 string)
- `liquidity_pool`: `{ action: "deposit"; liquidityPoolId: string; maxAmountA: string; maxAmountB: string; minPrice: string; maxPrice: string }` or `{ action: "withdraw"; liquidityPoolId: string; amount: string; minAmountA: string; minAmountB: string }` or `{ action: "info"; liquidityPoolId: string }`
- `stellar_toml`: `{ domain: string }` — fetches and parses the domain's SEP-1 `stellar.toml`
- `data_entry`: `{ action: "set"; name: string; value: string }` or `{ action: "delete"; name: string }` or `{ action: "get"; name: string; accountId?: string }` (`name` and `value` are at most 64 bytes)
- `sequence_number`: `{ action: "get"; accountId?: string }` or `{ action: "bump"; bumpTo: string | number | bigint }`
- `sponsored_account`: `{ newAccountPublicKey: string; startingBalance?: string; newAccountSignature?: string; newAccountSecret?: string }` (`startingBalance` defaults to `"0"`; supply `newAccountSecret` or a base64 `newAccountSignature` so the new account co-signs the `endSponsoringFutureReserves` operation, which the network requires)
- `cross_border_payment`: `{ anchorDomain: string; amount: string; assetCode: string; assetIssuer: string; sender: Party; receiver: Party; destinationAsset?: string; fundingMethod?: string; jwt?: string }` where `Party` is `{ customerId: string }` or `{ kyc: KycFields; type?: string }`. See [Cross-border payments (SEP-31)](./docs/reference/protocols.md#cross-border-payments-sep-31).
- `stellar_identity_auth`: `{ anchorUrl: string; publicKey?: string }` for SEP-10, or `{ homeDomain: string; contractAccount: string }` (a `C…` address) for SEP-45. Returns `{ token }`.
- `anchor_quote`: `{ anchorQuoteUrl: string; sellAsset: string; buyAsset: string; sellAmount?: string; buyAmount?: string; context?: "sep6" | "sep31"; jwtToken?: string }` (at least one of `sellAmount` / `buyAmount` is required)
- `set_options`: `{ homeDomain?: string; masterWeight?: number; lowThreshold?: number; medThreshold?: number; highThreshold?: number; setFlags?: number; clearFlags?: number; confirmLockoutRisk?: boolean; confirmAuthImmutable?: boolean }` (weights and thresholds are 0–255; `homeDomain` is at most 32 characters)
  > ⚠️ **Irreversible changes are guarded.** `masterWeight: 0` is rejected unless the account's other ed25519 signers can still meet the high threshold (pre-auth and hash-x signers don't count). Otherwise the agent would be permanently locked out of its account. `setFlags` including `AuthImmutableFlag` (`4`) is rejected because it permanently freezes the account's auth flags and blocks merging. Pass `confirmLockoutRisk: true` or `confirmAuthImmutable: true` only when you intend the irreversible outcome.

### AgentResult

```typescript
interface AgentResult {
  success: boolean;
  taskType: TaskType;
  data?: unknown;
  error?: string;
  errorType?: string;
  correlationId?: string;
  durationMs?: number;
  sequenceIndex?: number;
}
```

Task execution result. On success, `data` contains the tool's output. On failure, `error` is populated.

| Field | Present | Meaning |
|---|---|---|
| `success` | always | Whether the task completed. |
| `taskType` | always | The task type that was dispatched. |
| `data` | on success | The tool's output. |
| `error` | on failure | Failure message. For a `StructuredError` carrying context, the context is appended as `\| context: {...}` JSON — an auth rejection, for example, reports the signer that was presented and the one expected. Signing material is stripped before serialisation. |
| `errorType` | on failure | Machine-readable category (`UNAUTHORIZED_ERROR`, `TRANSACTION_FAILURE`, …) so callers can branch without string matching. |
| `correlationId` | always | Ties together every log line, persisted result, and webhook for this execution. |
| `durationMs` | usually | Wall-clock execution time. |
| `sequenceIndex` | `runSequence` only | Zero-based position of the task within the `runSequence` call. Since the sequence stops at the first failure, the last entry's `sequenceIndex` is the index of the task that failed — and it stays correct after the results are filtered or sorted, which array position does not. Absent on `run()`. |

---

## Contributing and security

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [ROADMAP.md](./ROADMAP.md). Report vulnerabilities privately as described in [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)
