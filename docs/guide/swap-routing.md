# Swap routing across liquidity sources

`swap` quotes the classic Stellar DEX (Horizon strict-send paths) and any
Soroban AMM quoters registered on `SwapTool`, then uses the route that delivers
the most of the buy asset. An AMM is used only when it beats the classic route.

- **Preview.** `new SwapTool(signer, quoters).preview(input)` returns every
  route's quote and the best one without sending anything.
- **Slippage.** The existing tolerance applies to each route: the classic route
  keeps its path-deviation check, and the chosen route's minimum received is the
  best quote minus `maxSlippagePct`.
- **Spending checks.** They apply to the amount sent (`sellAmount`), which is the
  same whichever route wins.
- **AMM quoters.** Nodal ships none. A quoter implements `AmmQuoter` (`name`,
  `quote(input)`, `execute(input, minDestAmount)`) for a venue such as Soroswap
  or Aquarius, using that venue's API or contract. A quoter that errors or has no
  route is skipped, so the classic route still works.
