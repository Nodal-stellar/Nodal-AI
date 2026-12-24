# Require approval above $50

**Goal:** hold any USDC payment above 50 for a person to approve, and run the
smaller ones straight away.

```bash
# .env
APPROVAL_THRESHOLDS=USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5:50
```

```ts
import { PayFiAgent } from './backend/agent';

const agent = new PayFiAgent();
const held = await agent.run({
  type: 'stellar_payment',
  payload: {
    destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    amount: '75',
    assetCode: 'USDC',
    assetIssuer: 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
  },
});
console.log(held.errorType, held.data);

const { approvalId } = held.data as { approvalId: string };
const decision = await agent.approve(approvalId, 'alice');
console.log(decision?.result?.success, decision?.result?.data);
agent.destroy();
```

**Expected output**

```text
PENDING_APPROVAL { status: 'pending_approval', approvalId: 'c5e1…', expiresAt: '2026-12-17T13:00:00.000Z' }
true { txHash: '0d9b…', ledger: 1234580, network: 'testnet' }
```

Nothing is signed while the payment is held, but its amount is reserved
against the spending limit. Use `agent.deny(approvalId, 'alice')` to reject it
and `agent.listApprovals()` to see what is waiting. Over HTTP, the same
decision is `POST /approvals/:id`.

**Related config:** `APPROVAL_THRESHOLD`, `APPROVAL_THRESHOLDS`,
`APPROVAL_TTL_MS`, `ADMIN_API_TOKEN`.

**Full guide:** [Approvals](../guide/approvals.md)
