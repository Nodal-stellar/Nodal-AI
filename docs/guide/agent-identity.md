# Agent identity page

Sellers receiving money from an agent can't normally tell who runs it or what
limits it has. Nodal can publish a signed identity document that answers both.

## Turning it on

Publication is opt-in. Set:

| Variable | Meaning |
|---|---|
| `AGENT_OPERATOR_NAME` | **Required.** Who runs the agent. Until it is set the routes answer `404`. |
| `AGENT_OPERATOR_CONTACT` | Optional. An email or URL sellers can use. |
| `AGENT_IDENTITY_URL` | Optional. Where the JSON is served; included in the toml section. |

The agent's public key, the network and the limits come from the agent's own
configuration, so the page cannot disagree with what the agent enforces.

## What is served

| Route | Content |
|---|---|
| `GET /.well-known/nodal-agent.json` | The identity document (below), public, no token |
| `GET /.well-known/nodal-agent.toml` | A `[[AGENTS]]` section to paste into the operator's `stellar.toml` |

```json
{
  "version": 1,
  "agent": { "publicKey": "G...", "network": "mainnet" },
  "operator": { "name": "Example Corp", "contact": "payments@example.com" },
  "policy": {
    "hash": "9f2c...",
    "limits": { "Spending limit per window": "100", "Window (hours)": "24" },
    "summary": ["Spending limit per window: 100", "Window (hours): 24"]
  },
  "generatedAt": "2026-12-20T10:00:00.000Z",
  "signature": "base64..."
}
```

`policy.hash` is the SHA-256 of the limits and destination policy, so a seller can
notice when the rules change without the page exposing anything private.

## Verifying it

The `signature` is an Ed25519 signature by `agent.publicKey` over the canonical
JSON (keys sorted, no whitespace) of the document without its `signature` field.
`verifyAgentIdentity(doc)` in `backend/identity/agentIdentity.ts` does this check.

A valid signature proves the document came from the holder of that key and was not
edited. It does not prove who the key belongs to: compare the public key with the
account you were paid from.

## Not included

The optional SEP-10 proof endpoint is not implemented.
