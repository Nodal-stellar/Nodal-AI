# Add a trustline

**Goal:** let the agent account hold an issued asset such as USDC.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'change_trust',
  payload: {
    action: 'add',
    assetCode: 'USDC',
    assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  },
});
console.log(result.success, result.data);
agent.destroy();
```

**Expected output**

```text
true { txHash: '51d2…', ledger: 1234575 }
```

Use `action: 'remove'` to drop the trustline once the balance is zero. Each
trustline raises the account's minimum XLM reserve by 0.5 XLM.

**Related config:** `AGENT_SECRET_KEY`.

**Full guide:** [Tools System](../guide/tools.md)
