# Glossary

This glossary keeps the Stellar- and PayFi-specific terms used in the repo in one place. The term links point to the canonical source for each definition, either Stellar docs/specs or this codebase.

| Term | Definition |
| --- | --- |
| [Agent Policy](./contracts/agent_policy/src/lib.rs) | On‑chain spending‑policy account that limits an agent's token spend per time window. |
| [Arbiter](./contracts/escrow/src/lib.rs) | The trusted third party named when an escrow is created; only the arbiter can release escrowed funds to the recipient. |
| [Claimable balance](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) | A ledger entry that reserves an asset until one of its claimants satisfies the predicate and claims it later. |
| [Circuit breaker](./backend/rpc_client.ts) | An opossum‑backed guard around RPC calls that opens after repeated failures and short‑circuits new calls until recovery. |
| [Escrow](./contracts/escrow/src/lib.rs) | The Soroban contract that locks a depositor's funds until the arbiter releases them to the recipient, or the depositor reclaims them after expiry. |
| [Fee-bump](./backend/tools/FeeBumpTool.ts) | A transaction envelope that wraps an already‑signed inner transaction so a different account (here, the agent) pays its fee, used for sponsored retries. |
| [Horizon](https://developers.stellar.org/docs/data/apis/horizon) | Stellar's HTTP API for account, transaction, and ledger data, plus transaction submission. |
| [M-of-N multisig](./backend/tools/MultiSigPaymentTool.ts) | A transaction that needs signatures from at least M of an account's N signers before it is valid, used for high‑value payments. |
| [nonce](./backend/tools/X402PaymentTool.ts) | A one‑time x402 challenge value used to prevent replay and to correlate the settled payment back to the original request. |
| [PayFi](./README.md) | Payment‑finance flows where value transfer is part of automated application logic, not just a manual user action. |
| [SAC](https://developers.stellar.org/docs/tokens/stellar-asset-contract) | Stellar Asset Contract, the built‑in contract interface for
| --- | --- |
| [Arbiter](./contracts/escrow/src/lib.rs) | The trusted third party named when an escrow is created; only the arbiter can release escrowed funds to the recipient. |
| [Atomic units](./backend/utils/amount.ts) | An amount written as a whole number of the asset's smallest unit (e.g. `10000000` for 1 XLM with 7 decimals), so no floating-point rounding can creep in. |
| [Audit log](./backend/persistence.ts) | The append-only, hash-chained `audit_log` table recording sensitive actions; `npm run audit:verify` detects any row that was changed, removed, or reordered. |
| [CAIP-2](https://chainagnostic.org/CAIPs/caip-2) | A chain-agnostic network identifier such as `stellar:pubnet` or `stellar:testnet`, used by x402 v2 to say which network a payment is on. |
| [Claimable balance](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances) | A ledger entry that reserves an asset until one of its claimants satisfies the predicate and claims it later. |
| [Circuit breaker](./backend/rpc_client.ts) | An opossum-backed guard around RPC calls that opens after repeated failures and short-circuits new calls until recovery. |
| [Escrow](./contracts/escrow/src/lib.rs) | The Soroban contract that locks a depositor's funds until the arbiter releases them to the recipient, or the depositor reclaims them after expiry. |
| [Facilitator](./backend/x402/client.ts) | A third-party service in x402 that verifies and settles a payment on behalf of the resource server; MPP Charge needs none. |
| [Fee-bump](./backend/tools/FeeBumpTool.ts) | A transaction envelope that wraps an already-signed inner transaction so a different account (here, the agent) pays its fee, used for sponsored retries. |
| [Horizon](https://developers.stellar.org/docs/data/apis/horizon) | Stellar's HTTP API for account, transaction, and ledger data, plus transaction submission. |
| [Idempotency key](./backend/agent.ts) | A caller-chosen ID sent with a task so that retrying the same request returns the first result instead of paying twice. |
| [Kill switch](./backend/kill_switch.ts) | A global pause (`POST /admin/pause` or `PAUSED=true`) that blocks every value-moving task while read-only tasks keep working. |
| [M-of-N multisig](./backend/tools/MultiSigPaymentTool.ts) | A transaction that needs signatures from at least M of an account's N signers before it is valid, used for high-value payments. |
| [MCP](https://modelcontextprotocol.io) | Model Context Protocol, the standard that lets an AI client (e.g. Claude Desktop) call the agent's tools through the Nodal MCP server. |
| [MPP](https://paymentauth.org/draft-stellar-charge-00) | Machine Payments Protocol, a way to pay for an HTTP request in response to a `402 Payment Required` challenge without a facilitator. |
| [MPP Charge](./backend/payments/mpp.ts) | The MPP mode where each paid request is settled by one on-chain SEP-0041 `transfer`, signed by the agent and broadcast by the server. |
| [MPP Session](./backend/payments/mpp_session.ts) | The MPP mode that streams many small payments through a payment channel; in this repo it is a simulated prototype that moves no funds. |
| [nonce](./backend/tools/X402PaymentTool.ts) | A one-time x402 challenge value used to prevent replay and to correlate the settled payment back to the original request. |
| [PayFi](./README.md) | Payment-finance flows where value transfer is part of automated application logic, not just a manual user action. |
| [Policy account](./backend/policy_account.ts) | A smart-contract account (`AGENT_POLICY_ACCOUNT`) that holds the agent's funds and enforces its spending policy on-chain; see Agent Policy. |
| [SAC](https://developers.stellar.org/docs/tokens/stellar-asset-contract) | Stellar Asset Contract, the built-in contract interface for Stellar assets and trustline balances used by Soroban contracts. |
| [SEP-0001](https://developers.stellar.org/docs/platforms/anchor-platform/sep-guide/sep1) | Stellar Info File, the `stellar.toml` metadata file anchors and apps use to discover endpoints, assets, and signing info. |
| [SEP-0010](https://developers.stellar.org/docs/build/apps/wallet/sep10) | Stellar Authentication, the challenge-response web auth standard used to establish an authenticated session with an anchor. |
| [SEP-0031](https://developers.stellar.org/docs/platforms/anchor-platform/sep-guide/sep31) | Cross-Border Payments, the standard for anchor-to-anchor and wallet-mediated cross-border payment flows. |
| [SEP-0038](https://developers.stellar.org/docs/build/apps/wallet/sep38) | Quote, the standard for requesting indicative or firm exchange quotes between Stellar and off-chain assets. |
| [SEP-0041](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0041.md) | Soroban Token Interface, the standard token functions (`transfer`, `balance`, `approve`, ...) that every SAC and custom token contract implements. |
| [Soroban](https://developers.stellar.org/docs/learn/fundamentals/stellar-data-structures/contracts) | Stellar's smart-contract platform and runtime for on-chain logic compiled to Wasm. |
| [Spending limit](./backend/spending_tracker.ts) | The cumulative cap (`AGENT_SPENDING_LIMIT`) on how much the agent may spend within a rolling window (`SPENDING_WINDOW_MS`); payments that would exceed it are rejected. |
| [Stroop](https://developers.stellar.org/docs/learn/glossary#stroop) | The smallest unit of a Stellar amount: one ten-millionth (0.0000001) of a unit; spending limits are tracked in stroops. |
| [Trigger](./backend/triggers.ts) | A stored "when X arrives from Y, do Z" rule that runs an agent task in response to an on-chain event, deduplicated so each event fires once. |
| [x402](https://www.x402.org) | An HTTP payment standard built on the `402 Payment Required` status: the server sends a challenge and the client pays and retries with a proof. |

