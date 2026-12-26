---
title: "Nodal 1.0 — Safe AI Agents That Pay on Stellar"
description: "Introducing Nodal v1.0: programmable on-chain policy accounts, x402 v2 machine-to-machine payments, MPP, MCP server support, human approvals, and a live kill switch on Stellar."
date: 2026-12-16
canonical_url: "https://nodal-stellar.github.io/Nodal-AI/blog/nodal-1-0-safe-ai-agents-stellar"
tags: ["stellar", "ai-agents", "x402", "mcp", "web3", "payments"]
---

# Nodal 1.0 — Safe AI Agents That Pay on Stellar

AI agents are rapidly moving from passive chat interfaces to autonomous workers that query live market feeds, call paid APIs, purchase compute, and coordinate across services. Yet the moment you give an autonomous agent a private key and tell it to pay for its own resources, you hit a fundamental wall: **agents need to pay, but they need to pay safely**.

Today we are excited to announce **Nodal 1.0**—an open-source payment and policy layer built on Stellar that gives AI agents verifiable spending autonomy backed by on-chain guardrails, instant human-in-the-loop approvals, and an emergency kill switch.

---

## The Problem: Autonomous Execution Meets Unbounded Risk

Giving an LLM-driven agent direct, unrestricted access to a funded wallet is a non-starter for production engineering teams:

1. **Prompt Injection & Runaway Loops:** A single malicious tool response or stuck retry loop can drain an entire hot wallet in seconds.
2. **All-or-Nothing Permissions:** Traditional key management forces a binary choice—either block every transaction for manual human signing (destroying autonomy) or hand over full signing authority (destroying safety).
3. **Fragmented Payment Protocols:** Agents operate across HTTP APIs (`402 Payment Required`), Model Context Protocol (MCP) tool servers, and multi-party agent pipelines, each requiring consistent settlement and auditability.
4. **Slow, Expensive Micro-Settlement:** Metered agent requests—paying fractions of a cent per API call or inference token—require sub-5-second finality and negligible transaction fees.

Stellar solves the settlement layer with fast finality, low fees, and native stablecoin liquidity (such as USDC). **Nodal 1.0** solves the control layer on top of it.

---

## What Nodal 1.0 Ships With

Nodal v1.0 brings together six core building blocks into a cohesive developer stack:

- **On-Chain Policy Account:** A Soroban smart-contract policy account that enforces per-transaction caps, rolling daily spend budgets, and destination allowlists directly on-chain—even if the off-chain agent runtime is compromised.
- **x402 v2 Support:** Full client and server middleware for HTTP `402 Payment Required` (`x402` v2) machine-to-machine payments, enabling agents to negotiate, verify, and settle pay-per-request API calls automatically.
- **Multi-Party Payments (MPP):** Coordinated payment splits and multi-hop settlement flows when an orchestrator agent delegates subtasks to specialized worker agents or tool providers.
- **Native MCP Server (`@nodal-stellar/mcp-server`):** Drop-in Model Context Protocol integration for Claude Code, Codex, Cursor, and custom MCP hosts so agents can inspect balances, check remaining policy budgets, and execute policy-bound payments natively.
- **Human-in-the-Loop Approvals:** Configurable approval thresholds that automatically execute low-value routine calls while pausing high-value or out-of-policy transactions for operator review.
- **Kill Switch & Operator Dashboard:** Real-time visibility into agent spend, pending approval queues, and a single-click emergency kill switch that immediately freezes all agent spending on-chain.

![Nodal 1.0 Agent Payment & Approval Flow](../assets/nodal-1-0-demo.gif)

---

## 3 Short Code Samples

### 1. Initialize a Policy-Guarded Nodal Client

Configure your agent with explicit per-transaction ceilings, daily limits, and human-approval thresholds on Stellar Testnet or Mainnet:

```ts
import { NodalClient } from '@nodal-stellar/sdk';

export const nodal = new NodalClient({
  network: 'testnet',
  secretKey: process.env.NODAL_SECRET_KEY!,
  policyAccountId: process.env.NODAL_POLICY_ACCOUNT_ID!,
  policy: {
    asset: 'USDC',
    maxPerTx: '5.00',
    dailyLimit: '25.00',
    requireApprovalAbove: '2.00',
  },
});
