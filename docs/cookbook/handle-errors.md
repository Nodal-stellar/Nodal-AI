# Handle failures by type

**Goal:** decide what to do with a failed task from its `errorType`, without
matching on error messages.

```ts
import { PayFiAgent } from './backend/agent';
import { ErrorType } from './backend/errors';

const agent = new PayFiAgent();
const result = await agent.run({
  type: 'stellar_payment',
  payload: { destination: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN', amount: '5' },
});

if (!result.success) {
  switch (result.errorType) {
    case ErrorType.NetworkTimeout:
    case ErrorType.RateLimitError:
      console.log('transient, retry later with the same idempotencyKey');
      break;
    case ErrorType.InsufficientFunds:
      console.log('top up the agent account');
      break;
    case ErrorType.PendingApproval:
      console.log('waiting for a person to approve');
      break;
    case ErrorType.AgentPaused:
      console.log('kill switch is on, payments are halted');
      break;
    default:
      console.error(result.errorType, result.error);
  }
}
agent.destroy();
```

**Expected output** (with an empty agent account)

```text
top up the agent account
```

`result.error` is the human-readable message; `result.errorType` is one of the
`ErrorType` values in `backend/errors.ts`.

**Related config:** `PAUSED` (the kill switch).

**Full guide:** [API Reference](../guide/api-reference.md)
