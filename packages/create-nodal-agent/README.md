# create-nodal-agent

Scaffold a [Nodal AI](https://github.com/Nodal-stellar/Nodal-AI) Stellar agent in one command.

```bash
npm create nodal-agent@latest my-agent
```

| Template             | What you get                                             |
|----------------------|----------------------------------------------------------|
| `x402-buyer`         | Agent that pays x402-paywalled APIs                      |
| `x402-seller-api`    | HTTP API that charges per request via x402               |
| `mcp-server`         | Nodal MCP server for Claude, Cursor or any MCP client    |
| `escrow-bot`         | Releases a Soroban escrow when a condition is met        |
| `telegram-approvals` | Approve or deny agent payments from Telegram             |

On testnet/futurenet a fresh key is generated and funded via Friendbot and written
to `.env`. Mainnet keys are never generated — you supply your own.

```
Options:
  -t, --template <name>   pick a template without prompting
  -n, --network <name>    testnet (default) | futurenet | mainnet
      --no-install        skip npm install
      --no-fund           do not create/fund a key
  -y, --yes               accept defaults
```

No runtime dependencies; keys are generated with `node:crypto`.
