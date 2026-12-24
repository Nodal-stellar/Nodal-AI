---
description: "Why use Nodal AI for agent payments on Stellar."
---

# Why Nodal AI?

Nodal AI gives an AI agent a Stellar account it can pay from, with guardrails
around every payment: spending limits, human approval, and simulation before
anything is signed. The use cases below show what that looks like in practice.
Each one lists the problem, the Nodal features it uses, and an example you can
run.

## Pay-per-call APIs for agents

**Problem.** An agent needs data or compute from a paid API. Signing up,
managing API keys and prepaying for credits doesn't work for software that
decides on its own which services to call.

**Nodal features used.**
- `agent.fetchPaid(url)` answers an HTTP `402 Payment Required` with an x402 v2
  payment and retries the request.
- `X402_MAX_PRICE`, the asset allow-list and the spending limit are checked
  before the signer is touched.
- On the API side, `nodalPaywall()` puts a price on any Express route.

**Run it.**
[`x402_full_flow.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/x402_full_flow.ts)
runs both sides offline with a mock facilitator.
[`ai_x402_agent.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/ai_x402_agent.ts)
adds autonomous planning and confirmation. Guide: [Payment Standard](./payfi.md).

## Bookkeeping and payroll agent

**Problem.** A finance agent prepares a payroll run or a batch of vendor
payouts. Sending them one by one is slow, can half-fail, and nobody signs off
on the large ones.

**Nodal features used.**
- The `batch_payment` task sends up to 100 payments in one atomic transaction,
  with amounts summed per asset in stroops.
- `APPROVAL_THRESHOLD` and `APPROVAL_THRESHOLDS` hold large payments as
  `pending_approval` until a person approves them.
- Every signed transaction is written to the audit log.

**Run it.**
[`batch_payment_csv.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/batch_payment_csv.ts)
pays every row of a CSV such as
[`sample_payments.csv`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/sample_payments.csv).
Guide: [Approvals](./approvals.md).

## Freelance escrow with automatic release

**Problem.** A client and a freelancer don't trust each other. The client's
funds should be locked up front and released only when the agreed condition is
met, without either side holding the money.

**Nodal features used.**
- The escrow Soroban contract, deployed and called with the `soroban_deploy`
  and `soroban_invoke` tasks.
- Payment triggers filtered by asset code and issuer, which fire the `release`
  call once the condition payment arrives.
- `requireApproval` on the trigger's task, for a human check before release.

**Run it.**
[`trigger_escrow_release.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/trigger_escrow_release.ts)
runs the whole flow on testnet, and
[`escrow_lifecycle.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/escrow_lifecycle.ts)
shows deploy, lock and release step by step. Tutorial:
[Escrow Trigger](../tutorials/trigger-escrow-release.md).

## Cross-border remittance agent

**Problem.** A sender holds XLM; the recipient wants USDC in another country,
or cash out through a local anchor. Converting by hand means several
transactions and exposure to the rate in between.

**Nodal features used.**
- The `path_payment` task: the sender pays XLM and the recipient receives USDC,
  converted through Stellar's DEX in one atomic transaction with a minimum
  received amount.
- SEP-10 authentication and SEP-6 deposits with anchors, and SEP-31
  cross-border payments.
- Per-asset `SPENDING_LIMITS` so each currency has its own cap.

**Run it.**
[`path_payment.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/path_payment.ts)
sends XLM that arrives as USDC.
[`anchor_deposit.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/anchor_deposit.ts)
authenticates with a testnet anchor and makes a deposit.

## Agent-to-agent services marketplace

**Problem.** One agent offers a service, such as summarising, scraping or
pricing, and other agents want to buy it per request. Neither side has an
account with the other.

**Nodal features used.**
- The seller puts its endpoint behind `nodalPaywall()`; the buyer calls it with
  `agent.fetchPaid()`. Payment and delivery happen in the same HTTP exchange.
- The MCP server exposes the agent's tools to LLM clients. Tools that move
  funds stay hidden unless `MCP_ALLOW_PAYMENTS=true`.
- Spending limits and destination policy bound what a buying agent can spend.

**Run it.**
[`x402_full_flow.ts`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/x402_full_flow.ts)
is a seller and a buyer in one script. Tutorial:
[MCP Client](../tutorials/mcp-client.md).
