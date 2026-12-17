# Track transactions with events

**Goal:** log every transaction the agent submits and confirms, for example to
update an order status or a dashboard.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
agent.on('tx:submitted', ({ taskType, hash }) => console.log(`${taskType} submitted ${hash}`));
agent.on('tx:confirmed', ({ hash, ledger }) => console.log(`confirmed ${hash} in ledger ${ledger}`));
agent.on('task:failed', (result) => console.error(`${result.taskType} failed: ${result.error}`));

await agent.run({
  type: 'stellar_payment',
  payload: { destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', amount: '2' },
});
agent.destroy();
```

**Expected output**

```text
stellar_payment submitted 4f1e…
confirmed 4f1e… in ledger 1234630
```

Every event carries the task's `correlationId`, which also appears in the logs,
persisted results and webhooks for the same task. `agent.destroy()` removes all
listeners.

**Related config:** `WEBHOOK_URL`, to receive the same results over HTTP.

**Full guide:** [Architecture](../guide/architecture.md)
