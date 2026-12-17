# Pay an x402 API

**Goal:** call an API that answers `402 Payment Required`, pay it, and get the
response, in one call.

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const { response, settlement } = await agent.fetchPaid('http://localhost:3000/forecast');
console.log(response.status, await response.json());
console.log('paid in tx', settlement?.transaction);
agent.destroy();
```

**Expected output**

```text
200 { city: 'Lagos', tempC: 31 }
paid in tx 7aa3…
```

A response that isn't a 402 is returned as-is and `settlement` is `undefined`.
The price, asset, spending limit and destination policy are all checked before
anything is signed; a price above `X402_MAX_PRICE` is refused.

**Related config:** `X402_MAX_PRICE`, `X402_ASSET_CODE`, `X402_ASSET_ISSUER`,
`X402_ALLOWED_ASSETS`.

**Full guide:** [Payment Standard](../guide/payfi.md). To serve the
`/forecast` endpoint used here, see [Paywall an Express route](./paywall-express-route.md).
