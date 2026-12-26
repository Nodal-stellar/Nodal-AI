---
description: "PayFi and the x402 payment standard in Nodal AI."
---

# PayFi & x402

## What is PayFi?

PayFi (Programmable Finance) enables autonomous, programmable financial operations on blockchain networks.

## x402 Payment Standard

Nodal AI implements the x402 payment standard for machine-to-machine value exchange.

### Key Features

- Standardized payment protocol
- Secure transaction flows
- Multi-chain support

### Using x402

```typescript
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();

// Pays the 402 challenge within the spending limits, then retries the request
const { response, settlement } = await agent.fetchPaid('https://api.example.com/paid');
```

## Next Steps

- [Security Model](./security.md) - Understand security considerations
