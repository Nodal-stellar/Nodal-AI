# Ecosystem Outreach & Content Plan

Tracking doc for getting Nodal AI in front of Stellar, x402, MCP, and AI-agent developer audiences. Related: [#1191](https://github.com/Nodal-stellar/Nodal-AI/issues/1191), [docs/listings.md](../listings.md), [docs/talks/](../talks/).

> **Ground rules for every pitch**
>
> - Only claim what the repo does today. The safe-to-say list below is checked against `main` at `fd36196`.
> - Contact channels below are the *expected* route. Check the current submission process before sending; editors change, and some outlets only accept pitches through a form.
> - Pitches go out from a maintainer or an approved contributor account. Log every send in the [tracker](#status-tracker) so nobody pitches the same editor twice.

---

## What we can say (verified) and what we can't (yet)

| Safe to claim | Source |
|---|---|
| TypeScript agent kit for Stellar with 19+ dispatchable task types (payments, Soroban invoke/query, path payments, DEX offers, fee bumps, multisig, batch payments, …) | [ARCHITECTURE.md](../../ARCHITECTURE.md#registered-task-types) |
| x402 challenge → Stellar payment → `X402PaymentProof`, with `verify()` that checks destination, amount, asset, memo, and payer on Horizon | `backend/tools/X402PaymentTool.ts` |
| Per-transaction `AGENT_SPENDING_LIMIT`, rolling-window spend tracking persisted to SQLite, and a hardcoded 10,000 mainnet cap | `backend/config.ts`, `backend/spending_tracker.ts` |
| x402 origin allowlist, persistent nonce replay protection, per-minute payment rate limit | `backend/tools/X402PaymentTool.ts`, `backend/nonce_store.ts` |
| Mandatory Soroban simulation before broadcast; SAC transfers found in simulation count against the spending limit | `backend/rpc_client.ts`, `backend/tools/SorobanInvokeTool.ts` |
| Two-phase multisig (return unsigned XDR → collect signatures → submit) as a human-approval path | `backend/tools/MultiSigPaymentTool.ts` |
| Testnet e2e round-trip for x402 and escrow | `tests/e2e/` |

| Do **not** claim yet | Why |
|---|---|
| "MCP server" / "works in Claude Desktop / Cursor out of the box" | There is no MCP server in the repo. MCP pitches are framed as "the policy layer an MCP payments tool should sit behind" until one ships. |
| "Compatible with the Coinbase facilitator / any x402 facilitator" | Nodal uses its own Stellar-native challenge schema (`X402ChallengeSchema`) rather than the upstream x402 `PaymentRequirements` / `X-PAYMENT` header flow. See [listings.md](../listings.md#interop-status). |
| "Simulated before broadcast" for *all* transactions | Horizon classic payments (including x402 payments) are exempt; only Soroban calls are simulated. |
| npm download counts | The package is `"private": true` and not published. |
| "Audited" | No third-party audit has been done. |

---

## Targets (10)

| # | Target | Audience | Channel (verify before sending) | Best-fit angle | Owner |
|---|---|---|---|---|---|
| 1 | **Stellar Developer Blog** (stellar.org/blog, developers category) | Stellar builders | SDF DevRel contact via Stellar Dev Discord or the SDF community team | A: Spending policies for agents on Stellar | _TBD_ |
| 2 | **Stellar Dev Discord** (showcase / ecosystem channels) | Stellar builders | Post in the community showcase channel | Demo clip + link to talk | _TBD_ |
| 3 | **dev.to `#stellar` tag** | Stellar + general devs | Self-publish on dev.to, tagged `stellar`, `x402`, `ai`, `typescript` | B: Build an x402 paywall client in 50 lines | _TBD_ |
| 4 | **x402 community** (x402 GitHub org discussions / ecosystem page) | x402 implementers | GitHub Discussions on the x402 repo; ecosystem listing PR (see [listings.md](../listings.md)) | C: x402 on Stellar, threat model and design notes | _TBD_ |
| 5 | **x402 community calls / Discord** | x402 implementers | Ask for a 5-minute demo slot | Live demo from [docs/talks/demo-script.md](../talks/demo-script.md) | _TBD_ |
| 6 | **MCP newsletter #1** (e.g. PulseMCP weekly) | MCP server/client builders | Submission form or editor email on the site | A, reframed: "guardrails an MCP payments tool needs" | _TBD_ |
| 7 | **MCP community directory/newsletter #2** | MCP builders | Directory listing *only after* an MCP server ships; until then, pitch the article | A | _TBD_ |
| 8 | **AI-agent newsletter #1** (e.g. an agent-engineering weekly) | Agent framework devs | Editor email / tip form | A: why agents need spending policies, not just wallets | _TBD_ |
| 9 | **AI-agent newsletter #2** (e.g. a general AI-dev daily digest) | Broad AI devs | Tip form; usually needs a published article to link to | Link to published A or C | _TBD_ |
| 10 | **Stellar Community Fund / Stellar Wave channels** | SCF voters, Wave contributors | Community update post alongside the SCF submission | Progress update + roadmap | Maintainers |

Targets 6, 8, and 9 are slots, not commitments: the owner picks the specific outlet when they claim the row, and records the real name in the tracker.

---

## Pitch template

Keep it under 150 words. Editors skim.

```text
Subject: [Article pitch] <angle title> — x402 agent payments on Stellar

Hi <name>,

I maintain/contribute to Nodal AI, an open-source TypeScript kit that lets AI agents pay
on Stellar, including answering x402 "402 Payment Required" challenges.

Pitch: <one-sentence thesis, e.g. "An agent with a wallet and no spending policy is an
open tab. Here are the four controls we put between the model and the signer.">

What readers get:
- <concrete takeaway 1>
- <concrete takeaway 2>
- Runnable code against Stellar testnet (repo: https://github.com/Nodal-stellar/Nodal-AI)

Length ~<1,200> words, with diagrams. I can adapt it to your format or write a shorter
<newsletter blurb / tutorial> version.

Thanks,
<name> — <role>, Nodal AI
```

**Before sending:** check the pitch against the [do-not-claim list](#what-we-can-say-verified-and-what-we-cant-yet), link a published draft or gist if you can, and add a row to the tracker.

---

## Article ideas

### A. "An agent with a wallet is an open tab: spending policies for autonomous payments"

- **Audience:** AI-agent and MCP developers. Stellar knowledge not required.
- **Thesis:** Prompt injection, runaway loops, and malicious payees turn an agent's signing key into a liability. Model alignment is not a payment control. You need deterministic guards that sit outside the model.
- **Outline:** threat model (injected payee, inflated amount, replayed challenge, loop) → per-tx limit → rolling window → origin allowlist → nonce replay store → rate limit → multisig as human approval → what's still unsolved.
- **Code:** `assertWithinSpendingLimit`, `ALLOWED_X402_ORIGINS`, `SqliteNonceStore`.

### B. "Paying for an API with x402 on Stellar testnet, step by step"

- **Audience:** dev.to `#stellar` readers, hackathon builders.
- **Thesis:** Hands-on tutorial. Fund testnet accounts, issue a test asset, answer a challenge, verify the proof on Horizon.
- **Outline:** follows `tests/e2e/x402_roundtrip.test.ts` and `scripts/examples/respond_x402.ts`. End with how the memo is derived (`SHA-256(nonce)`, first 28 hex chars) and why the server must do the same.

### C. "x402 on Stellar: design notes and open questions"

- **Audience:** the x402 community and facilitator implementers.
- **Thesis:** What a Stellar-native x402 flow looks like today, where it departs from the upstream spec (challenge shape, proof format, no facilitator), and a proposal for converging, i.e. the interop work tracked in [listings.md](../listings.md).
- **Why it matters:** It invites feedback from facilitator maintainers before we ask them for a listing.

---

## Status tracker

Update this table in the PR that sends or publishes something. One row per pitch or post.

| Date sent | Target (#) | Outlet / contact | Angle | Sender | Status | Published URL | Notes |
|---|---|---|---|---|---|---|---|
| _YYYY-MM-DD_ | 1 | _Stellar Dev Blog_ | A | _@handle_ | Not sent | — | |
| | 3 | dev.to `#stellar` | B | | Drafting | — | Self-publish; no approval needed |
| | 4 | x402 GitHub Discussions | C | | Not sent | — | Send after interop status is confirmed |

**Status values:** `Not sent` → `Drafting` → `Sent` → `Accepted` / `Declined` / `No reply (14d)` → `Published`.

**Follow-up rule:** one polite follow-up after 7 days. After 14 days with no reply, mark `No reply (14d)` and move on.
