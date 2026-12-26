---
description: "How Nodal agents sell and buy tasks over the A2A protocol, paid with x402."
---

# A2A protocol

**Status:** spike in `backend/a2a/`, written against
[A2A 1.0](https://github.com/a2aproject/A2A/blob/main/docs/specification.md)
(JSON-RPC binding).

A2A lets agents find each other and exchange tasks. It does not define payment,
so Nodal uses x402 on the same HTTP request: sellers reuse `nodalPaywall`, and
buyers reuse the x402 client with its limits.

## Mapping

| A2A | Nodal |
|---|---|
| Agent card | Generated from the configured skills and prices |
| `AgentSkill` | A handler function, or a read-only Nodal task type |
| `SendMessage` | Runs one skill and returns a completed task |
| `GetTask` | Reads a recent task from memory. Free |
| Price | x402 v2 `402` response, also listed in the card extension below |
| Skill selection | `message.metadata.skillId`. Optional when there is one skill |

A2A 1.0 serves the card at `/.well-known/agent-card.json`. The older
`/.well-known/agent.json` is served too.

### x402 pricing v1

The card lists prices in `capabilities.extensions`, under `params.prices`, as
`{ skillId, price, asset, network }`. They are informative: the `402` response
decides what is charged, and the buyer's `maxPrice` decides what is paid.

## Sell a skill

```ts
import express from 'express';
import { PayFiAgent, createA2ARouter } from 'nodal-ai';

const app = express();
app.use(
  createA2ARouter(new PayFiAgent(), {
    name: 'Ledger agent',
    description: 'Answers questions about Stellar accounts',
    version: '1.0.0',
    publicUrl: 'http://localhost:4001',
    skills: [
      {
        id: 'account-info',
        name: 'Account info',
        description: 'Balances and details of a Stellar account',
        tags: ['stellar'],
        price: '0.01',
        taskType: 'account_info',
      },
    ],
  })
);
app.listen(4001);
```

`X402_FACILITATOR_URL` must be set for paid skills.

## Buy a task

```ts
import { PayFiAgent, callA2AAgent } from 'nodal-ai';

const { task, settlement } = await callA2AAgent(new PayFiAgent(), 'http://localhost:4001', {
  skillId: 'account-info',
  parts: [{ data: { publicKey: 'G...' } }],
  maxPrice: '0.02',
});
```

To try a paid task on testnet, run the two programs above as separate processes
with different funded accounts. Both need a USDC trustline, and the buyer needs
testnet USDC.

## Safety

- **Sellers cannot expose spending.** A skill with a value-moving task type is
  rejected at startup. Handler functions are the operator's responsibility.
- **Requests are validated before payment**, and a failed task returns HTTP 500,
  which the paywall does not settle.
- **Buyers stay on the host they named.** A card that points to another origin is
  refused, as are redirects.
- **Limits apply.** `maxPrice` caps the call, on top of the agent's origin, asset,
  destination and spending limits. The kill switch stops new calls.
- **Replies are untrusted.** Do not pass them to an LLM as instructions.

## Not in the spike

Streaming, push notifications, cancellation, multi-turn tasks, signed agent
cards, caller authentication and stored tasks. Approval thresholds do not cover
x402 fetches, so `maxPrice` and the spending limits are the controls here.
