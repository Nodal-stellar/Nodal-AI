# Nodal AI Documentation

Nodal AI is a modular, production-ready Agent Kit for autonomous PayFi (Payment-Finance)
flows on the Stellar Network.

---

## How a request flows through Nodal AI

The diagram below shows the full path from an LLM tool call to on-chain settlement.
Click any box to open the relevant source file or guide.

<div align="center">

![Nodal AI request-flow architecture diagram](./public/architecture.svg)

</div>

> **Source file:** [`docs/public/architecture.svg`](./public/architecture.svg) — open it
> in any editor to adjust colours, add nodes, or export for talks and social posts.
> The same diagram is embedded in [ARCHITECTURE.md](../ARCHITECTURE.md).

---

## Key concepts

| Layer | What it does | Key file |
|-------|--------------|----------|
| **LLM / MCP trigger** | Claude, OpenAI Agents, or any MCP client dispatches a task | [`backend/agent.ts`](../backend/agent.ts) |
| **Policy & Limits** | Spending cap, approval gate, nonce replay guard | [`backend/spending_tracker.ts`](../backend/spending_tracker.ts) |
| **Orchestrator** | Routes tasks to the right tool, emits events | [`backend/agent.ts`](../backend/agent.ts) |
| **Tools** | StellarPayment, SorobanInvoke, X402Payment, and 9 more | [`backend/tools/`](../backend/tools/) |
| **Signer** | Keypair lives in a closure — secret never logged | [`backend/config.ts`](../backend/config.ts) |
| **Stellar Network** | Horizon (payments), Soroban RPC (contracts), x402 (PayFi) | [`backend/rpc_client.ts`](../backend/rpc_client.ts) |

---

## Get started

- **[Quick Start](../README.md#quick-start)** — clone, configure, and run in minutes
- **[Try it → AI wallet tutorial](./tutorials/ai-wallet-with-spending-limits.md)** —
  give Claude Desktop a Stellar wallet with spending limits in 10 minutes
- **[Try it → Paid AI API tutorial](./tutorials/paid-ai-api-with-x402.md)** —
  build and monetise a paid API endpoint using the x402 protocol
- **[Architecture deep-dive](../ARCHITECTURE.md)** — component dependencies, dispatch
  flow, simulation gate, escrow state machine

---

## Tutorials

| Tutorial | Time | What you build |
|----------|------|----------------|
| [AI wallet with spending limits](./tutorials/ai-wallet-with-spending-limits.md) | 10 min | Connect Nodal AI to Claude Desktop on testnet with per-asset limits and an approval gate |
| [Paid AI API with x402](./tutorials/paid-ai-api-with-x402.md) | 30 min | Paywall an Express endpoint, make it discoverable, and watch earnings on-chain |

---

## Load testing

See [load-testing.md](./load-testing.md) for baseline numbers and how to run the
load test suite yourself.
---
description: "Nodal AI is a Stellar agent kit with spending limits, approvals, x402 and MPP payments and an MCP server."
layout: home

hero:
  name: Nodal AI
  text: Modular, secure Stellar Agent Kit
  tagline: With PayFi / x402 support
  actions:
    - theme: brand
      text: Get Started
      link: /guide/introduction
    - theme: alt
      text: API Reference
      link: /api/

features:
  - title: Autonomous PayFi
    details: Built-in support for the x402 payment standard, enabling seamless machine-to-machine value exchange.
  - title: Modular Architecture
    details: Swap in new tools, chain actions, and orchestrate complex workflows without touching core signing logic.
  - title: Safety-First Design
    details: Every transaction is simulated via Soroban RPC before broadcast, and all secrets remain strictly externalized.
