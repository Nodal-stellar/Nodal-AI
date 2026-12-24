# {{name}}

A Nodal MCP server on Stellar **{{network}}** — gives Claude, Cursor or any MCP
client Stellar tools (balances, payments, x402, Soroban).

```bash
npm run config   # prints the mcpServers block to paste into your client
npm start        # runs the server over stdio
```

Payments stay disabled until you opt in; start on testnet and set spending limits
in `.env` before enabling them.
