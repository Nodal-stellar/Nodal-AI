# FAQ and Troubleshooting

The errors people run into most often, with the cause and the fix. Stellar
result codes (`tx_*`, `op_*`) also come back from `explainError()` in
`backend/ai/explain.ts`, whose `faqUrl` links to the matching entry here.

## Accounts and funding

### My testnet account doesn't exist (`tx_no_source_account`) {#tx-no-source-account}

**Cause.** A new keypair is not an account until someone funds it. Every
transaction from an unfunded `AGENT_PUBLIC_KEY` fails with
`tx_no_source_account`.

**Fix.** On testnet, fund it with Friendbot:
`agent.run({ type: 'friendbot', payload: { publicKey: '<G...>' } })`, or
`stellar keys fund`. On mainnet, send it at least the minimum reserve
(1 XLM) from another account.

### The destination account doesn't exist (`op_no_destination`) {#op-no-destination}

**Cause.** You paid a `G...` address that has never been funded.

**Fix.** A plain payment can't create an account. Ask the recipient to fund
their account first, or create it with the `sponsored_account` task.

### Friendbot fails on mainnet {#friendbot-mainnet}

**Cause.** Friendbot only exists on testnet and futurenet. The `friendbot` task
fails with a `CONFIG_ERROR` when `STELLAR_NETWORK=mainnet`.

**Fix.** Check `STELLAR_NETWORK`. On mainnet, fund accounts with a real payment.

### `tx_insufficient_balance` {#tx-insufficient-balance}

**Cause.** The agent account can't pay the fee and still keep its minimum
reserve.

**Fix.** Add XLM. The reserve is 1 XLM plus 0.5 XLM for each trustline, offer,
signer and data entry, so an account with several trustlines needs more than
it seems.

### `op_low_reserve` {#op-low-reserve}

**Cause.** The operation would take the account below its minimum reserve,
usually when adding a trustline, offer or data entry.

**Fix.** Fund the account with more XLM, or remove unused trustlines and
offers first.

### `op_too_many_subentries` {#op-too-many-subentries}

**Cause.** The account has hit the limit on trustlines, offers, signers and
data entries.

**Fix.** Remove the ones you no longer need (`change_trust` with
`action: 'remove'`, `dex_offer` with `action: 'delete'`, `data_entry` with
`action: 'delete'`).

## Trustlines and assets

### The USDC trustline is missing on the agent account (`op_src_no_trust`) {#op-src-no-trust}

**Cause.** The agent is sending or receiving an issued asset (such as USDC)
without a trustline for it.

**Fix.** Add one:
`agent.run({ type: 'change_trust', payload: { action: 'add', assetCode: 'USDC', assetIssuer: '<G...>' } })`.
Use the issuer for your network: on testnet USDC is
`GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`.

### The recipient has no trustline (`op_no_trust`) {#op-no-trust}

**Cause.** The destination account has no trustline for the asset you are
sending, so it can't hold it.

**Fix.** The recipient has to add the trustline; the agent can't do it for
them. Alternatively, pay in XLM or use `path_payment` to deliver an asset they
already hold.

### `op_not_authorized` {#op-not-authorized}

**Cause.** The asset's issuer requires authorization and hasn't authorized the
sending or receiving account.

**Fix.** Ask the issuer (or anchor) to authorize the account, usually after
KYC.

### `op_line_full` {#op-line-full}

**Cause.** The recipient's trustline limit would be exceeded.

**Fix.** Send less, or ask the recipient to raise the limit on their
trustline.

### `op_underfunded` {#op-underfunded}

**Cause.** The agent doesn't hold enough of the asset being sent. For XLM, the
part locked as minimum reserve can't be spent.

**Fix.** Check the balance with `balance_check`, then top up or send less.

## Transactions

### `tx_bad_seq` {#tx-bad-seq}

**Cause.** The transaction's sequence number no longer matches the account.
This happens when two transactions from the same account are built at the same
time, or when another process (or another agent instance) uses the same key.

**Fix.** Run the task again; it is rebuilt from the account's current sequence
number. Don't share one `AGENT_SECRET_KEY` between independent services.

### `tx_insufficient_fee` {#tx-insufficient-fee}

**Cause.** The network is under surge pricing and the fee bid was too low.

**Fix.** Retry, or wrap the transaction with the `fee_bump` task to pay a
higher fee.

### `tx_bad_auth` {#tx-bad-auth}

**Cause.** The transaction doesn't carry enough signature weight. Common after
changing account thresholds or signers, or with multisig accounts.

**Fix.** Check the account's signers and thresholds (`account_info`), and use
`multisig_payment` to collect the missing signatures.

### A payment fails asking for a memo {#memo-required}

**Cause.** The destination (often an exchange) requires a memo to credit your
payment (SEP-29). The agent refuses to send without one rather than lose the
funds.

**Fix.** Add the memo the recipient gave you: `memo` (and `memoType` if it is
not text) in the `stellar_payment` payload.

### `Error(Contract, #N)` from a Soroban call {#error-contract}

**Cause.** The contract rejected the call with its own error code `N`.

**Fix.** Look up `N` in the contract's error enum. Run the call with
`simulateOnly: true` to see diagnostic events without submitting.

### `SIMULATION_BUDGET_EXCEEDED` {#simulation-budget}

**Cause.** A Soroban call used more CPU or memory than the simulation budget
allows.

**Fix.** Split the work into smaller calls, or pass fewer arguments per call.
This can be retried with a smaller call; a contract error usually can't.

## x402 payments

### 403 from the facilitator {#facilitator-403}

**Cause.** The facilitator refused to verify or settle the payment. The usual
reasons: it requires an API key and `X402_FACILITATOR_API_KEY` is missing or
wrong, or it doesn't serve the network or asset in the payment.

**Fix.** Set `X402_FACILITATOR_API_KEY` for facilitators that need one (such as
the OpenZeppelin Relayer). On testnet, `https://x402.org/facilitator` needs no
key. Check that `STELLAR_NETWORK` and the payment asset match what the
facilitator supports.

### `exceeds X402_MAX_PRICE` {#x402-max-price}

**Cause.** The API asked for more than the agent is allowed to pay per request.

**Fix.** That is the guard working. Raise `X402_MAX_PRICE` only if the price is
expected.

## Guardrails

### `Cumulative spending ... exceeds limit` {#spending-limit}

**Cause.** The payment would take the agent over its spending limit for the
current window (`AGENT_SPENDING_LIMIT`, or the per-asset `SPENDING_LIMITS`).

**Fix.** Wait for the window (`SPENDING_WINDOW_MS`) to roll, or raise the
limit. If the message says the asset is not in the per-asset spending limits,
add it to `SPENDING_LIMITS` or set `SPENDING_LIMITS_ALLOW_UNKNOWN=true`.

### `AGENT_PAUSED` {#agent-paused}

**Cause.** The kill switch is on, so every value-moving task is refused.
Read-only tasks still work.

**Fix.** Resume with `POST /admin/resume` (Bearer `ADMIN_API_TOKEN`) once it is
safe, and check `PAUSED` in the environment: `PAUSED=true` starts the agent
paused.

### `PENDING_APPROVAL` {#pending-approval}

**Cause.** The amount is above `APPROVAL_THRESHOLD` (or its per-asset
`APPROVAL_THRESHOLDS` entry), or the task set `requireApproval`. Nothing was
signed.

**Fix.** Approve or deny it with `POST /approvals/:id` or `agent.approve(id)`.
See [Approvals](./approvals.md).

### `POLICY_VIOLATION` {#policy-violation}

**Cause.** The destination isn't allowed by `PAYMENT_DESTINATION_POLICY`: it
isn't on the allowlist, or it is on the denylist.

**Fix.** Add it to `PAYMENT_DESTINATIONS` (or `PAYMENT_DESTINATIONS_FILE`) if
the policy is `allowlist`, or remove it there if the policy is `denylist`.

### `IDEMPOTENCY_CONFLICT` {#idempotency-conflict}

**Cause.** An `idempotencyKey` was reused with a different payload.

**Fix.** Use a new key for a different operation. Reusing the same key with
the same payload returns the stored result instead of paying twice.

## Setup

### The agent exits at startup with configuration errors {#config-invalid}

**Cause.** A required environment variable is missing or malformed, for
example `AGENT_SECRET_KEY` that is not an `S...` key or a `HORIZON_URL` that is
not a URL.

**Fix.** Copy `.env.example` to `.env` and fill in each value the error lists.
`npm run doctor` checks the rest of your setup.
