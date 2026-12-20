---
name: nodal
description: Build autonomous AI agents on Stellar with Nodal—including x402 HTTP pay-per-request buyer/seller payments, spend limits, human approvals, and MCP server integration. Use when building agents that pay for APIs, monetize endpoints with x402 on Stellar, or manage agentic wallets and policy guardrails.
---

# Build Agents with Nodal on Stellar

Nodal enables AI agents to hold Stellar wallets, enforce programmable spend policies, request human-in-the-loop approvals, and execute HTTP `402 Payment Required` (`x402`) machine-to-machine payments on Stellar.

## When to Use Nodal

Use Nodal when building:
- **x402 Buyer Agents**: Agents that autonomously discover and pay for metered HTTP APIs, data feeds, or compute endpoints on Stellar.
- **x402 Seller Endpoints**: APIs or MCP tools that gate access behind Stellar `x402` payment challenges and verify settlement before serving responses.
- **Policy-Guarded Agent Wallets**: Autonomous workflows requiring per-transaction caps, daily spend budgets, allowlisted recipients, or human approval thresholds.
- **MCP-Enabled Tooling**: Exposing Nodal wallet, payment, and approval operations to Claude Code, Codex, or custom Model Context Protocol (MCP) clients.

## Installation & Setup

Install the Nodal SDK and CLI packages:

```bash
npm install @nodal-stellar/sdk
