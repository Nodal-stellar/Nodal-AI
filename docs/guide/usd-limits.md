# USD-denominated limits

Per-asset limits mean configuring each asset separately. Owners think in dollars:
"max $100 a day across everything". Set one USD limit and Nodal converts every
payment to dollars with on-chain prices and counts it against a rolling window.

## Turning it on

| Variable | Meaning |
|---|---|
| `USD_SPENDING_LIMIT` | Dollars allowed per window across all assets. Unset = no USD limit. |
| `REFLECTOR_CONTRACT_ID` | The [Reflector](https://reflector.network) oracle contract to read. Use the address Reflector publishes for your network. |
| `USD_REFERENCE_ASSET` | Optional `CODE:ISSUER` of a USD stable asset. When the oracle has no price, the agent asks the Stellar DEX how much of it one unit of the asset buys. |
| `USD_PRICE_MAX_AGE_MS` | How old a price may be. Default 900000 (15 minutes). |

The window is the same rolling window as the other spending limits
(`SPENDING_WINDOW_MS`, default 24 hours). The USD limit is **additional**: it never
loosens a per-asset limit.

## How a payment is checked

1. Each amount in the task is priced: Reflector first (`lastprice` for the asset;
   native XLM is tried as Reflector's `XLM` symbol and as its Stellar asset
   contract), then the DEX quote.
2. A price older than `USD_PRICE_MAX_AGE_MS` is ignored.
3. The dollars already used in the window plus this payment must not exceed the limit.
   If they would, the task is **refused** with a policy-violation error that shows
   the numbers.
4. Dollars are counted as pending as soon as the task starts and become permanent when
   it succeeds; a failed task gives them back.

## Fail closed

If an asset has **no fresh price** (the oracle is down, has no feed for it, or its
last price is stale, and the DEX fallback is not configured or has no route), the
task is **held for approval**, with the reason shown, instead of being paid
unchecked. An operator can approve it knowing the limit could not be verified;
dollars for an approved task with no price are not counted.

## Notes

- Values are converted with floating-point numbers and rounded to a millionth of a
  dollar; the per-asset limits keep exact 7-decimal amounts.
- Reflector prices are read by simulation, so no fee is paid and nothing is signed.
