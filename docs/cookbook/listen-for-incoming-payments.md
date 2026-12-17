# React to incoming payments

**Goal:** watch the agent account for incoming USDC and forward each payment
of 100 or more to a treasury account.

```bash
# .env
TRIGGER_ALLOW_PAYMENTS=true
```

```ts
import { PayFiAgent } from './backend/agent';
import { TriggerManager } from './backend/triggers';

const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

const agent = new PayFiAgent();
const manager = new TriggerManager(agent);
await manager.start();

const trigger = await manager.createTrigger({
  source: 'payment',
  filter: { assetCode: 'USDC', assetIssuer: USDC_ISSUER, minAmount: '100' },
  task: {
    type: 'stellar_payment',
    payload: {
      destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
      amount: '100',
      assetCode: 'USDC',
      assetIssuer: USDC_ISSUER,
    },
  },
});
agent.on('task:complete', (result) => console.log('forwarded', result.data));
console.log('watching with', trigger.id);
```

**Expected output**

```text
watching with trig_1765972800000_k3j9x2a
forwarded { txHash: '88b0…', ledger: 1234620, network: 'testnet' }
```

Always set `assetIssuer` with a non-XLM `assetCode`; without it the filter
matches any asset named `USDC`. Each payment fires the trigger once. Add
`requireApproval: true` to the task to hold each forward for a person, and call
`manager.stop()` when you are done.

**Related config:** `TRIGGER_ALLOW_PAYMENTS`, `TRIGGER_EVENTS_RETENTION_MS`.

**Full guide:** [Triggers](../guide/triggers.md)
