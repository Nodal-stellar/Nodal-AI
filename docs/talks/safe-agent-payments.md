---
marp: true
theme: default
paginate: true
title: Safe Agent Payments
description: Threat models, spending policies, approvals, and x402 on Stellar
footer: "Safe Agent Payments · CC BY 4.0 · github.com/Nodal-stellar/Nodal-AI"
---

# Safe Agent Payments

### Threat models, spending policies, and x402 on Stellar

_Speaker name_ · _Event name_ · _YYYY-MM-DD_

<!-- Licensed CC BY 4.0. See docs/talks/LICENSE.md -->

---

# The problem in one line

> An agent with a wallet and no policy is an **open tab**.

- Agents now call paid APIs, buy compute, and settle with each other
- HTTP 402 + x402 makes "pay for this request" a machine-readable step
- The model decides *whether* to pay; something else must decide *whether it's allowed*

---

# Threat model

| Threat | Example |
|---|---|
| **Injected payee** | A web page tells the agent "send the fee to G…ATTACKER" |
| **Inflated amount** | A resource server asks for 500 instead of 0.5 |
| **Replay** | The same 402 challenge is paid twice |
| **Runaway loop** | A retry bug pays every second for an hour |
| **Key exposure** | The secret leaks into logs, errors, or prompts |
| **Contract side-effects** | A "read" call quietly moves tokens |

---

# Principle: policy lives outside the model

- Prompts and alignment are **not** payment controls
- Guards must be **deterministic code** between the model and the signer
- Fail closed: if a check can't run, the payment doesn't happen
- Every rejection is **observable** (event, log, correlation ID)

---

# Layer 1 — Spending policy

```ts
// backend/agent.ts — before any payment-bearing task
assertWithinSpendingLimit(payload.amount);
```

- **Per-transaction limit:** `AGENT_SPENDING_LIMIT`
- **Rolling window:** cumulative spend within `SPENDING_WINDOW_MS`, persisted to SQLite so a restart doesn't reset it
- **Hard ceiling:** a hardcoded mainnet cap that config can't override
- Batch payments are checked **in aggregate**, not per item

---

# Layer 2 — Who are we paying?

- **Origin allowlist:** `ALLOWED_X402_ORIGINS`. Challenges from other hosts are rejected
- **Self-payment guard:** the agent can't pay itself
- **Schema validation:** malformed challenges never reach the network (Zod)
- **Expiry:** expired challenges are rejected before signing

---

# Layer 3 — Replay & rate

- **Nonce store:** each challenge nonce is paid at most once (SQLite-backed, pluggable for Redis etc.)
- **Rate limit:** `MAX_X402_PAYMENTS_PER_MINUTE` caps runaway loops
- Old nonces are pruned after the max challenge TTL

---

# Layer 4 — Hidden value movement

- Soroban calls go through a **mandatory simulation** before broadcast
- SAC `transfer` / `transfer_from` / `burn` events in the simulation that debit the agent are **summed and counted against the spending limit**
- A "harmless" contract call that moves 10,000 tokens is caught *before* signing

⚠️ Classic Horizon payments have no simulation endpoint, so they rely on Layers 1–3.

---

# Layer 5 — Humans in the loop

- High-value payments → **multisig** (`multisig_payment`)
- Phase 1: the agent returns an **unsigned XDR**
- Phase 2: humans or other services sign out-of-band, then the agent submits
- Stellar's native M-of-N thresholds enforce it on-chain, not just in our code

---

# Layer 6 — Keys & errors

- Secrets come from env / AWS Secrets Manager and are never stored on objects
- Error messages are sanitised: secret-key patterns → `[REDACTED]`
- Every task has a `correlationId` across logs, DB rows, and webhooks

---

# x402 in 60 seconds

```text
Agent ──GET /data──────────────▶ Resource server
Agent ◀──402 + challenge─────── (amount, payTo, nonce, expiresAt)
Agent ──policy checks ✓──▶ Stellar payment (memo = H(nonce))
Agent ──retry + proof──────────▶ Resource server
                                 └─ verifies tx on Horizon
```

- The proof is a **pointer to on-chain truth** (`txHash`), not a bearer token
- The server checks destination, amount, asset, memo, and payer

---

# Demo

### Answer a 402 challenge on Stellar testnet, then watch the policy say no

1. Happy path: challenge → payment → proof → verify
2. Over-limit challenge → rejected before signing
3. Replayed nonce → rejected
4. Untrusted origin → rejected

---

# Honest gaps

- Nodal's challenge format is **Stellar-native**, not yet the upstream x402 `PaymentRequirements` / `X-PAYMENT` header flow, and there's **no facilitator integration** yet
- No third-party **audit** yet
- Spending limits are per-amount across assets. **Asset-aware** budgets are future work
- Approvals are multisig-only. A policy-driven "ask a human above X" hook is future work

---

# Takeaways

1. Write the **threat model** before you write the tool
2. Put **deterministic guards** between model and signer
3. Make limits **persistent** (restarts shouldn't reset budgets)
4. Use the chain's own primitives: **multisig, memos, simulation**
5. Treat payment proofs as **pointers to verifiable state**

---

# Thanks

- Repo: **github.com/Nodal-stellar/Nodal-AI**
- Slides & demo: `docs/talks/`
- Recording: _link_

_Speaker name_ · _@handle_

<sub>"Safe Agent Payments" by the Nodal AI contributors, CC BY 4.0</sub>
