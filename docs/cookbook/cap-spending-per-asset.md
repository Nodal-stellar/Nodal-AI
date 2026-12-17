# Cap spending per asset

**Goal:** give each asset its own spending cap over a rolling window, so the
agent can spend at most 100 XLM and 50 USDC a day.

```bash
# .env
SPENDING_LIMITS=XLM:100,USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5:50
SPENDING_WINDOW_MS=86400000
```

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'stellar_payment',
  payload: {
    destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    amount: '60',
    assetCode: 'USDC',
    assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  },
});
console.log(result.success, result.error);
agent.destroy();
```

**Expected output**

```text
false Cumulative spending for USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5 would reach 60.0000000, which exceeds limit 50.0000000
```

The payment is refused before anything is signed. Assets not listed in
`SPENDING_LIMITS` are denied unless `SPENDING_LIMITS_ALLOW_UNKNOWN=true`.
Without `SPENDING_LIMITS`, the single `AGENT_SPENDING_LIMIT` applies to every
asset.

**Related config:** `SPENDING_LIMITS`, `SPENDING_LIMITS_ALLOW_UNKNOWN`,
`SPENDING_WINDOW_MS`, `AGENT_SPENDING_LIMIT`.

**Full guide:** [AI Payment Safety](../guide/ai-safety.md)
