# Retry a payment safely

**Goal:** retry after a timeout or crash without paying twice.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const task = {
  type: 'stellar_payment',
  payload: { destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', amount: '10' },
  idempotencyKey: 'invoice-2026-0042',
};

const first = await agent.run(task);
const retry = await agent.run(task);
console.log(first.data, retry.data);
agent.destroy();
```

**Expected output**

```text
{ txHash: '2c7d…', ledger: 1234610, network: 'testnet' } { txHash: '2c7d…', ledger: 1234610, network: 'testnet' }
```

The second call returns the stored result instead of sending again. Reusing a
key with a different payload fails with `IDEMPOTENCY_CONFLICT`; a call made
while the first is still running fails with `IDEMPOTENCY_IN_PROGRESS`. Keys
expire after 24 hours. Use one key per business operation, such as an invoice
or payout ID.

**Related config:** `DB_PATH` (SQLite, the default) or `DATABASE_URL`
(Postgres), where the stored results live.

**Full guide:** [API Reference](../guide/api-reference.md)
