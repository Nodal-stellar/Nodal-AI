# Speaker Notes — Safe Agent Payments

Target length: **22 minutes** (17 min slides + 5 min demo), plus Q&A. Timings are cumulative.

> Tone: this is an engineering talk about a hard problem. Mention Nodal as "how we did it" and spend more time on *why* than *what*. If you're short on time, cut Layer 6 and the takeaways slide first.

---

### 1. Title (0:00–0:30)

Introduce yourself in one line. Say what the audience will leave with: a threat model and a checklist they can apply to any agent that pays, whatever chain or framework it uses.

### 2. The problem (0:30–2:00)

- Open with the "open tab" line and pause.
- x402 makes payment a normal step in an HTTP request. That's great for machine commerce, but it also means a model can trigger a payment just by following a link.
- Key point: **the model chooses; policy permits.** Those are separate components.

### 3. Threat model (2:00–4:30)

Go through the table and give one concrete story for each row. Good ones:

- *Injected payee:* indirect prompt injection in a scraped page.
- *Runaway loop:* a retry-on-failure loop where the "failure" is a slow server that actually got paid.
- *Contract side-effects:* "I only called `claim()`" — but `claim()` also transferred tokens out.

Ask the audience: "Which of these does your current agent stop?"

### 4. Principle (4:30–5:30)

Deterministic, fail-closed, observable. Everything that follows applies these three words.

### 5. Layer 1: Spending policy (5:30–7:30)

- Per-tx limit catches inflated amounts.
- The rolling window catches loops. Stress that **it's persisted**. An in-memory budget resets on every crash-restart, which is exactly when a loop is most likely.
- The mainnet hard cap is defence against misconfiguration: even a bad env var can't exceed it.
- Batch payments: the limit applies to the *sum*. Otherwise 100 payments of 99 slip past a limit of 100.

### 6. Layer 2: Who are we paying? (7:30–9:00)

- An origin allowlist is the cheapest high-value control. If you know which APIs your agent should pay, list them.
- Honest note: if `ALLOWED_X402_ORIGINS` is unset, Nodal logs a warning and accepts all origins. Recommend setting it in production.

### 7. Layer 3: Replay & rate (9:00–10:00)

- Nonces are stored before the proof is returned. Paying the same challenge twice is rejected.
- The store is an interface (`INonceStore`). For multi-instance deployments use a shared store; the default SQLite file is per-host.

### 8. Layer 4: Hidden value movement (10:00–11:30)

- This slide surprises people the most. Soroban simulation already tells you which token transfers a call *would* make, so read the events and count them.
- Be explicit about the caveat on the slide: classic payments aren't simulated, because Horizon has no simulation endpoint.

### 9. Layer 5: Humans in the loop (11:30–13:00)

- Multisig is the strongest approval mechanism because the **chain** enforces it.
- The flow has two phases (unsigned XDR, then signatures). Mention that this fits approval UIs, Slack bots, and hardware wallets.

### 10. Layer 6: Keys & errors (13:00–14:00)

Quick pass. Secrets leak most often through **error messages and logs**, so mention redaction.

### 11. x402 in 60 seconds (14:00–15:00)

Walk the diagram. Stress that the proof is a pointer to on-chain state that the server verifies itself, so there's no bearer token to steal.

Memo detail, if the audience is technical: the memo is the first 28 hex chars of `SHA-256(nonce)`, because Stellar text memos cap at 28 bytes.

### 12. Demo (15:00–20:00)

Switch to the terminal and follow [demo-script.md](./demo-script.md). If anything fails, go straight to the recorded fallback. Don't debug on stage.

### 13. Honest gaps (20:00–21:00)

Saying this builds trust, so don't skip it. In particular, Nodal doesn't yet speak the upstream x402 header format or integrate with facilitators. Invite collaborators.

### 14. Takeaways (21:00–21:45)

Read the five lines. These are what people photograph.

### 15. Thanks (21:45–22:00)

Point to the repo and `docs/talks/`. Mention that the deck is CC BY, so they can reuse it at their own meetup.

---

## Likely Q&A

| Question | Answer |
|---|---|
| Why not just give the agent a small wallet? | That's a good layer 0, and you should do it. But a small wallet still drains to zero. Policies decide *who* and *how often*, not just *how much*. |
| Does this work with OpenAI / Claude / LangChain agents? | Nodal sits below the model. Any framework that can call a function can dispatch a task. There's no MCP server yet. |
| Is this compatible with Coinbase's x402 facilitator? | Not today. Nodal uses a Stellar-native challenge format. Interop work is tracked in `docs/listings.md`. |
| Is it audited? | No, not yet. An audit is a funding goal. |
| Why Stellar? | Settlement in seconds at sub-cent fees, native multisig and memos, built-in asset issuance, and Soroban for programmable escrow. |
