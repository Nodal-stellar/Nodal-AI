# Fund a testnet account

**Goal:** get free testnet XLM from Friendbot for a new account.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'friendbot',
  payload: { publicKey: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN' },
});
console.log(result.success, result.data);
agent.destroy();
```

**Expected output**

```text
true { funded: true, txHash: 'f04a…' }
```

Friendbot only exists on testnet and futurenet. On mainnet the task fails with
a `CONFIG_ERROR`.

**Related config:** `STELLAR_NETWORK=testnet`.

**Full guide:** [Your First Agent](../tutorials/first-agent.md)
