---
description: "Configure a Nodal AI agent."
---

# Agent Configuration

## Configuration Options

`PayFiAgent` reads its configuration from environment variables, validated at startup by `backend/config.ts`.

## Environment Variables

Required environment variables:

- `AGENT_SECRET_KEY` - Your Stellar secret key (use external secret management in production)
- `HORIZON_URL` - Horizon endpoint
- `SOROBAN_RPC_URL` - Soroban RPC endpoint
- `X402_ASSET_ISSUER` - Issuer of the x402 payment asset

Common optional variables:

- `STELLAR_NETWORK` - Stellar network to use (`testnet`, `mainnet` or `futurenet`)
- `AGENT_SPENDING_LIMIT` - Spending limit per asset

See [`.env.example`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/.env.example) for the full list.

## Next Steps

- [Tools System](./tools.md) - Learn about the tools framework
