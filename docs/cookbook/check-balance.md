# Check a balance

**Goal:** read one asset balance of any account before deciding to pay.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'balance_check',
  payload: {
    publicKey: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    assetCode: 'USDC',
    assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  },
});
console.log(result.success, result.data);
agent.destroy();
```

**Expected output**

```text
true 120.5000000
```

Omit `assetCode` for the XLM balance. For every balance of the agent's own
account, run `account_info` with an empty payload.

**Related config:** `HORIZON_URL`.

**Full guide:** [Tools System](../guide/tools.md)
