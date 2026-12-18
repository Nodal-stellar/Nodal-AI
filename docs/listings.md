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

---

## Awesome Lists

Curated "awesome" lists bring steady long-term developer traffic. One entry
per list, matched to each list's existing format and section. Update the
status column as PRs move (`To open` → `PR open` → `Merged` / `Closed`).

| List | Section | PR | Status | Last checked |
| :--- | :--- | :--- | :--- | :--- |
| [stellar/awesome-stellar](https://github.com/stellar/awesome-stellar) | Developer Resources → Tools / Libraries | — | To open | 2026-12-18 |
| [punkpeye/awesome-mcp-servers](https://github.com/punkpeye/awesome-mcp-servers) | Finance & Fintech | — | To open | 2026-12-18 |
| [xpaysh/awesome-x402](https://github.com/xpaysh/awesome-x402) | MCP Integration / AI Agents | — | To open | 2026-12-18 |
| [e2b-dev/awesome-ai-agents](https://github.com/e2b-dev/awesome-ai-agents) | Open-source projects | — | To open | 2026-12-18 |
| [hamiha70/awesome-402](https://github.com/hamiha70/awesome-402) | Libraries & Tools | — | To open | 2026-12-18 |

Target: PRs open to at least 4 lists.

### Entries (copy-paste)

**awesome-stellar**

```markdown
- [Nodal AI](https://github.com/Nodal-stellar/Nodal-AI) - Agent kit for AI agents that pay on Stellar: spending limits, human approvals (dashboard, Telegram, Slack, Discord), x402 and an MCP server.
```

**awesome-mcp-servers** (follow the list's emoji legend: 📇 TypeScript, ☁️/🏠 deployment)

```markdown
- [Nodal-stellar/Nodal-AI](https://github.com/Nodal-stellar/Nodal-AI) 📇 🏠 ☁️ - Stellar payments for AI agents with spending limits, policy guardrails, human approval and x402 paid-API fetch.
```

**awesome-x402**

```markdown
- [Nodal AI](https://github.com/Nodal-stellar/Nodal-AI) - x402 client and server on Stellar for AI agents, with per-asset spending limits, approvals and an MCP server.
```

**awesome-ai-agents** (this list uses a block per project: category, description, links)

```markdown
## [Nodal AI](https://github.com/Nodal-stellar/Nodal-AI)
Payments for AI agents on Stellar with guardrails
### Category
Finance, Build your own
### Description
- Lets agents pay (Stellar, USDC, x402) inside spending limits and on-chain policy
- Holds large payments for human approval from a dashboard, Telegram, Slack or Discord
- Ships an MCP server and an n8n node
### Links
- [GitHub](https://github.com/Nodal-stellar/Nodal-AI)
```

**awesome-402**

```markdown
- [Nodal AI](https://github.com/Nodal-stellar/Nodal-AI) - TypeScript agent kit that pays HTTP 402 / x402 endpoints on Stellar under spending limits and human approval.
```

### Checklist per PR

1. Read the list's CONTRIBUTING and match its ordering (usually alphabetical) and punctuation.
2. One entry per PR, commit message `Add Nodal AI`.
3. Paste the PR URL into the table and set the status to `PR open`.
