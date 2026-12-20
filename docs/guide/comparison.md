---
description: Nodal AI compared with Coinbase AgentKit, Stellar AI Agent Kit and Stellar Raven on spending limits, approvals, x402, MPP and MCP.
---

# Nodal AI vs Coinbase AgentKit, Stellar AI Agent Kit and Raven

**Last checked: 2026-12-16.** Re-check quarterly (next: March 2027). "Not stated" means the cited source does not mention it, not that it is impossible. Found a mistake? [Open an issue](https://github.com/Nodal-stellar/Nodal-AI/issues).

The Stellar AI Agent Kit column describes the [Stellar Community Fund submission](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw), which is a plan; we did not verify what has shipped. Other open-source projects use similar names and are not covered here.

| | Nodal AI | Coinbase AgentKit | Stellar AI Agent Kit | Stellar Raven |
|---|---|---|---|---|
| **What it is** | Agent kit and MCP server for Stellar payments ([src](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md)) | Toolkit that gives agents a wallet and onchain actions ([src](https://github.com/coinbase/agentkit/blob/main/README.md)) | Funded proposal: tools that expose Soroban contracts to agents ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Remote MCP server for Stellar docs and ecosystem data ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **Chains** | Stellar ([src](https://github.com/Nodal-stellar/Nodal-AI/blob/main/README.md)) | EVM and Solana wallet providers ([src](https://github.com/coinbase/agentkit/tree/main/typescript/agentkit/src/wallet-providers)) | Stellar (Soroban) ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Knowledge about Stellar; does not sign transactions ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **Wallet / signer** | Local key, AWS Secrets Manager, Vault transit ([src](../reference/operations.md#remote-signer-backends)) | CDP, Privy, viem, ZeroDev, Solana keypair ([src](https://github.com/coinbase/agentkit/tree/main/typescript/agentkit/src/wallet-providers)) | Delegated Policy Signers (proposed) ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | None ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **Spending policy** | Per-asset rolling limits, mainnet cap, on-chain policy account ([src](../reference/operations.md#spending-limit-enforcement)) | No built-in spend caps ([src](https://github.com/coinbase/agentkit/blob/main/README.md)) | Signer rules with quotas (proposed) ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Does not move funds ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **Human approval** | Built in, with named approvers and 2-of-N ([src](../reference/operations.md#human-in-the-loop-approvals)) | Not built in; add via middleware ([src](https://github.com/coinbase/agentkit/blob/main/README.md)) | Not stated ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Does not move funds ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **Kill switch** | Yes ([src](../reference/operations.md#kill-switch)) | Not stated ([src](https://github.com/coinbase/agentkit/blob/main/README.md)) | Not stated ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Does not move funds ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **x402** | Buyer and seller ([src](../reference/protocols.md#x402-payment-flow)) | x402 action provider ([src](https://github.com/coinbase/agentkit/tree/main/typescript/agentkit/src/action-providers/x402)) | Not stated ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Not stated ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **MPP** | Charge (client); Session is a prototype that moves no funds ([src](./mpp.md)) | Not stated ([src](https://github.com/coinbase/agentkit/blob/main/README.md)) | Not stated ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Not stated ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **MCP** | Server (experimental) ([src](./mcp.md)) | Framework extension ([src](https://github.com/coinbase/agentkit/tree/main/typescript/framework-extensions)) | Server generator for contracts (proposed) ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Server ([src](https://developers.stellar.org/docs/build/building-with-ai)) |
| **Framework adapters** | MCP; LangChain example for the Python client ([src](https://github.com/Nodal-stellar/Nodal-AI/blob/main/clients/python/README.md)) | LangChain, Vercel AI SDK, MCP, AutoGen, OpenAI Agents SDK, Pydantic AI, Strands ([src](https://github.com/coinbase/agentkit/blob/main/README.md)) | Targets LangChain, OpenAI, Claude (proposed) ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Any MCP client ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **Language SDKs** | TypeScript; Python HTTP client ([src](https://github.com/Nodal-stellar/Nodal-AI/blob/main/clients/python/README.md)) | TypeScript, Python ([src](https://github.com/coinbase/agentkit/blob/main/README.md)) | TypeScript, Python (proposed) ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | None needed (MCP) ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |
| **License** | MIT ([src](https://github.com/Nodal-stellar/Nodal-AI/blob/main/LICENSE)) | Apache-2.0 ([src](https://github.com/coinbase/agentkit/blob/main/LICENSE.md)) | Not stated ([src](https://communityfund.stellar.org/submissions/recmbfFnpx6eVThqw)) | Apache-2.0 ([src](https://github.com/stellar-experimental/stellar-raven#readme)) |

## When to use Nodal AI

You pay on Stellar and want limits, approval and a kill switch enforced on agent tasks, with x402 built in. Direct `fetchPaid()` x402 calls enforce spending limits only, not approval or the kill switch.

## When another tool fits better

- **Coinbase AgentKit:** you need EVM or Solana, hosted wallets, or many framework adapters.
- **Stellar AI Agent Kit:** your main job is exposing your own Soroban contracts as MCP tools. Check its current status first.
- **Stellar Raven:** you want your coding agent to answer Stellar questions. It is not a payment kit, and works alongside Nodal AI.
- **Production mainnet use:** several Nodal AI features are marked experimental or prototype. Review them before relying on them.
