# Pay in USDC via a path payment

**Goal:** spend XLM while the recipient receives USDC, converted through
Stellar's DEX in the same transaction.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'path_payment',
  payload: {
    destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    sendAsset: { code: 'XLM' },
    sendAmount: '10',
    destAsset: { code: 'USDC', issuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5' },
    maxSlippageBps: 100,
  },
});
console.log(result.success, result.data ?? result.error);
agent.destroy();
```

**Expected output**

```text
true { txHash: 'e6c8…', ledger: 1234590 }
```

Without `destMinAmount`, the minimum the recipient must receive is the best
path's quote minus `maxSlippageBps` (default 50, i.e. 0.5%). If the rate moves
further than that, the transaction fails and nothing is spent. The amount is
charged against the spending limit of the asset you send.

**Related config:** `SPENDING_LIMITS`, `HORIZON_URL`.

**Full guide:**
[`path_payment.ts` example](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/path_payment.ts)
