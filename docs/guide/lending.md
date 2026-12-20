# Lending idle treasury (Blend)

The `lend` tool supplies to and withdraws from a [Blend](https://github.com/blend-capital/blend-contracts-v2)
v2 lending pool. **It is off by default.**

## Turn it on

```bash
LENDING_ENABLED=true
LENDING_ALLOWED_POOLS=C...pool1,C...pool2   # only these pools can be used
LENDING_MAX_TREASURY_PCT=20                 # max share of the treasury in a pool (default 20)
LENDING_MIN_SPENDING_BALANCE=100            # floor for the rebalance action
```

## Task

```json
{ "type": "lend", "payload": {
  "action": "supply",
  "pool": "C...", "asset": "C...", "assetCode": "USDC", "assetIssuer": "G...",
  "amount": "250.0000000" } }
```

`action` is `supply`, `withdraw` or `rebalance`. `rebalance` withdraws just enough
to bring the spending balance back up to `LENDING_MIN_SPENDING_BALANCE`, bounded by
what has been supplied. Run it from a trigger or cron; the agent does not call it
by itself when a payment fails for lack of funds. Add `"simulateOnly": true` to dry-run.

## Rules enforced

- Refused unless `LENDING_ENABLED=true` and the pool is in `LENDING_ALLOWED_POOLS`.
- A supply is counted against the agent's spending limit and approval threshold like
  any value-moving task. A withdraw returns the agent's own funds.
- A supply cannot put more than `LENDING_MAX_TREASURY_PCT` of (spending balance +
  supplied) into pools, per asset.

## Risks

- **Smart-contract risk.** A pool can be exploited or paused; supplied funds are not
  covered by Nodal's policy contract once they leave the account.
- **Liquidity.** A withdraw can fail when the pool's utilization is high.
- **Oracle and liquidation risk** apply to borrowers, but a pool's bad debt can reduce
  suppliers' value.
- **Bookkeeping resets on restart.** The supplied total is kept in memory, so a
  restarted agent undercounts what is already in a pool until it is supplied or
  withdrawn again.
- Only supply and withdraw are used. The agent never borrows.

The call is `submit(from, spender, to, requests)` with one request, where Supply is
request type 0 and Withdraw is 1 (`pool/src/contract.rs` and `pool/src/pool/actions.rs`
in `blend-contract-v2`). `from`, `spender` and `to` are the agent itself.
