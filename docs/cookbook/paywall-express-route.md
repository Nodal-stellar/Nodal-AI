# Paywall an Express route

**Goal:** charge for an HTTP endpoint with x402, so agents pay per request.

```ts
import express from 'express';
import { nodalPaywall } from './backend/x402/middleware';

const app = express();
app.get(
  '/forecast',
  nodalPaywall({ price: '0.01', description: 'One weather forecast' }),
  (_req, res) => {
    res.json({ city: 'Lagos', tempC: 31 });
  }
);
app.listen(3000, () => console.log('listening on http://localhost:3000'));
```

**Expected output**

```text
listening on http://localhost:3000
```

A request without payment gets `402` with a `PAYMENT-REQUIRED` header. A paid
retry is verified and settled by the facilitator before your handler runs.
Payment goes to the agent account unless you pass `payTo`; pass `asset: 'XLM'`
to charge in XLM instead of the configured x402 asset.

**Related config:** `X402_FACILITATOR_URL` (required unless you pass
`facilitatorUrl`), `X402_FACILITATOR_API_KEY`, `X402_ASSET_CODE`.

**Full guide:** [Payment Standard](../guide/payfi.md). To call it, see
[Pay an x402 API](./pay-x402-api.md).
