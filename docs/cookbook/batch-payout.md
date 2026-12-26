# Pay many recipients at once

**Goal:** run a payroll or payout list as one transaction: either every
payment lands or none does.

```ts
import { PayFiAgent } from './backend/agent';

const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'batch_payment',
  payload: {
    payments: [
      { destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', amount: '1200', assetCode: 'USDC', assetIssuer: USDC_ISSUER },
      { destination: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5', amount: '950', assetCode: 'USDC', assetIssuer: USDC_ISSUER },
      { destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', amount: '25' },
    ],
  },
});
console.log(result.success, result.data ?? result.error);
agent.destroy();
```

**Expected output**

```text
true { txHash: 'a41f…', ledger: 1234600, skipped: 0 }
```

A batch holds 1 to 100 payments; `assetCode` defaults to XLM. Totals are
checked against the spending limit per asset. Pass `failFast: true` to stop at
the first invalid row instead of reporting every problem.

**Related config:** `SPENDING_LIMITS`, `APPROVAL_THRESHOLDS`.

**Full guide:**
[`batch_payment_csv.ts` example](https://github.com/Nodal-stellar/Nodal-AI/blob/main/scripts/examples/batch_payment_csv.ts)
