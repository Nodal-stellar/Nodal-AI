# Send USDC (or any issued asset)

**Goal:** pay in an issued asset instead of XLM. Name both the code and the
issuer: anyone can issue an asset called `USDC`.

```ts
import { PayFiAgent } from './backend/agent';

const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'stellar_payment',
  payload: {
    destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    amount: '25',
    assetCode: 'USDC',
    assetIssuer: USDC_ISSUER,
  },
});
console.log(result.success, result.data ?? result.error);
agent.destroy();
```

**Expected output**

```text
true { txHash: '9c0e…', ledger: 1234570, network: 'testnet' }
```

The agent account needs a USDC trustline first; see
[Add a trustline](./add-trustline.md).

**Related config:** `SPENDING_LIMITS` (per-asset caps).

**Full guide:** [Payment Standard](../guide/payfi.md)
