---
description: Spending limits, webhooks, kill switch, approvals, metrics, mainnet checklist and remote signers.
---

# Security and Operations

## Security Policy

Security is the foundation of PayFi. See [SECURITY.md](https://github.com/Nodal-stellar/Nodal-AI/blob/main/SECURITY.md) for the full responsible disclosure policy, response SLAs, core security invariants, and secret management guidelines. See [AI Payment Safety](../guide/ai-safety.md) for every way an LLM, MCP client, or event can cause a payment, and which controls apply.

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

A ready-made Grafana dashboard lives in [`docs/grafana/nodal-dashboard.json`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/docs/grafana/nodal-dashboard.json) — import it and pick your Prometheus data source.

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
