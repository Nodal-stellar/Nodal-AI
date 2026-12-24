# 5-Minute Live Demo Runbook

Shows one successful x402 payment on Stellar testnet, followed by three payments the policy refuses.

> **Golden rule:** If any step fails on stage, say "here's the recording" and play the fallback. Don't debug live.

---

## Prep (the day before)

- [ ] Funded testnet agent account (`AGENT_SECRET_KEY`), via Friendbot
- [ ] `.env` contains `STELLAR_NETWORK=testnet`, `HORIZON_URL`, `SOROBAN_RPC_URL`, `X402_ASSET_CODE`, `X402_ASSET_ISSUER`
- [ ] Set **`AGENT_SPENDING_LIMIT=5`** (low, so the over-limit rejection is obvious)
- [ ] Set **`ALLOWED_X402_ORIGINS=api.example.com`**
- [ ] Use a fresh `DB_PATH` (e.g. `./demo.db`) so earlier nonces and spend windows don't interfere
- [ ] Run the full demo twice end to end. Record the second run as the **fallback video**
- [ ] Testnet resets periodically. Check the date of the next reset against the event date
- [ ] Terminal font ≥ 20pt, dark theme, notifications off, Wi-Fi + phone hotspot backup

**Fastest happy path:** the testnet round-trip test already sets up the resource server account, issues a test asset, establishes trustlines, pays, and verifies:

```bash
npm run test:e2e -- tests/e2e/x402_roundtrip.test.ts
```

Use it to rehearse. On stage, prefer the step-by-step script below so the audience sees each stage.

---

## On stage (5:00)

### 0:00–0:30 — Set the scene

> "Our agent just requested a paid API and got back a `402 Payment Required` with this challenge."

Show the challenge object from `scripts/examples/respond_x402.ts` and point at the fields: `resource`, `amount`, `payTo`, `nonce`, `expiresAt`.

### 0:30–2:00 — Happy path

```bash
npx ts-node scripts/examples/respond_x402.ts
```

Before running, make sure `payTo` is a funded testnet account that trusts the asset (set up in prep), and the amount is under the limit (e.g. `0.5`).

Narrate:

1. Spending check passes (0.5 ≤ 5)
2. Origin `api.example.com` is allowlisted
3. Payment submitted; memo = first 28 hex chars of SHA-256(nonce)
4. Proof printed: `txHash`, `payer`, `nonce`

Open the `txHash` on a testnet explorer (Stellar Expert testnet) and show the destination, amount, and memo.

> "The proof isn't a token. It's a pointer. The server checks this transaction itself."

### 2:00–3:00 — Rejection 1: over limit

Edit the challenge: `amount: "50"` and a **new** nonce. Run it again.

Expected: `Payment amount 50 USDC exceeds AGENT_SPENDING_LIMIT of 5` (the asset code comes from `X402_ASSET_CODE`). The task fails before anything is signed.

### 3:00–3:45 — Rejection 2: replay

Restore `amount: "0.5"` and **reuse the nonce from the happy path**. Run.

Expected: `x402: nonce already used`.

### 3:45–4:30 — Rejection 3: untrusted origin

Fresh nonce, change `resource` to `https://evil.example.net/data`. Run.

Expected: `x402: untrusted resource origin`.

### 4:30–5:00 — Wrap

> "One payment went through. Three were refused, and the model wasn't asked about any of them. That's the point."

Return to the slides ("Honest gaps").

---

## Expected outputs cheat-sheet

| Step | Expected message (source) |
|---|---|
| Over limit | `Payment amount … <ASSET> exceeds AGENT_SPENDING_LIMIT of …` (`backend/agent.ts`) |
| Replay | `x402: nonce already used` (`backend/tools/X402PaymentTool.ts`) |
| Bad origin | `x402: untrusted resource origin` (`backend/tools/X402PaymentTool.ts`) |
| Expired | `x402 challenge expired at …` (bonus, if time allows) |
| Rate limit | `x402: rate limit exceeded` (bonus, set `MAX_X402_PAYMENTS_PER_MINUTE=1`) |

## Troubleshooting (rehearsal only)

| Symptom | Likely cause |
|---|---|
| `op_no_trust` | `payTo` account or agent lacks a trustline for the asset |
| `op_underfunded` | Agent holds too little of the asset; fund it from the issuer |
| Happy path rejected as replay | Stale `DB_PATH`. Delete the demo DB |
| Friendbot 429 / timeout | Testnet congestion. Fund accounts the day before |
