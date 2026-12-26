# Send XLM

**Goal:** pay an amount of XLM from the agent account.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'stellar_payment',
  payload: {
    destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    amount: '1.5',
    memo: 'invoice 42',
  },
});
console.log(result.success, result.data);
agent.destroy();
```

**Expected output**

```text
true { txHash: '3b1f…', ledger: 1234567, network: 'testnet' }
```

**Related config:** `AGENT_SECRET_KEY`, `STELLAR_NETWORK`, `HORIZON_URL`,
`AGENT_SPENDING_LIMIT`.

**Full guide:** [Quick Start](../guide/quick-start.md)
