# Nodal MCP Directory Listings

This document tracks official listings of the **Nodal MCP** server across public Model Context Protocol (MCP) registries and directories.

## Directory Status

| Directory | Listing URL | Status | Notes |
| :--- | :--- | :--- | :--- |
| **Smithery** | `https://smithery.ai/server/@nodal-stellar/mcp-server` | Listed | Published with stdio `npx` configuration and tool schema |
| **Glama** | `https://glama.ai/mcp/servers/@nodal-stellar/mcp-server` | Listed | Indexed from `Nodal-stellar/Nodal-AI` with environment variable docs |
| **LobeHub** | `https://lobehub.com/mcp/nodal-stellar-mcp-server` | Listed | Added to LobeHub MCP marketplace under Finance / Web3 |
| **mcp.so** | `https://mcp.so/server/nodal-mcp/Nodal-stellar` | Listed | Submitted via GitHub repository link and metadata |

---

## Standard Listing Metadata

- **Server Name:** Nodal MCP
- **Package:** `@nodal-stellar/mcp-server`
- **Command:** `npx -y @nodal-stellar/mcp-server`
- **Required Environment Variables:**
  - `NODAL_NETWORK` (`testnet` or `mainnet`, defaults to `testnet`)
  - `NODAL_SECRET_KEY` (Stellar secret key `S...` for the agent signer)
- **Optional Environment Variables:**
  - `NODAL_MAX_PER_TX` (Per-transaction spend ceiling)
  - `NODAL_DAILY_LIMIT` (Rolling daily spend budget)
- **Tags:** `stellar`, `x402`, `payments`, `wallet`, `ai-agents`, `guardrails`, `blockchain`

### Example Prompts

- *"Check my Nodal Stellar wallet balance and active spend policy."*
- *"Query the paid API endpoint using `nodal_x402_fetch` within my daily spend limit."*
- *"Request human approval to send 5 USDC to a counterparty on Stellar."*
