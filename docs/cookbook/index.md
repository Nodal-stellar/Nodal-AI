# Cookbook

Short, copy-paste recipes for common agent payment tasks. Each one has a goal,
a snippet, the output to expect, the config it depends on, and a link to the
full guide.

Snippets run from the repository root, like the guides, and use top-level
`await`; in a CommonJS file, wrap them in an `async` function. Every snippet is
type-checked against the current sources in CI (`tests/docs_snippets.test.ts`).
Try them on testnet first.

## Payments

- [Send XLM](./send-xlm.md)
- [Send USDC (or any issued asset)](./send-usdc.md)
- [Pay in USDC via a path payment](./pay-usdc-via-path-payment.md)
- [Pay many recipients at once](./batch-payout.md)
- [Retry a payment safely](./idempotent-payments.md)

## x402

- [Pay an x402 API](./pay-x402-api.md)
- [Paywall an Express route](./paywall-express-route.md)

## Guardrails

- [Cap spending per asset](./cap-spending-per-asset.md)
- [Require approval above $50](./require-approval.md)
- [Handle failures by type](./handle-errors.md)

## Accounts

- [Fund a testnet account](./fund-testnet-account.md)
- [Add a trustline](./add-trustline.md)
- [Check a balance](./check-balance.md)

## Events

- [React to incoming payments](./listen-for-incoming-payments.md)
- [Track transactions with events](./track-transactions.md)
