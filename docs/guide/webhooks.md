# Webhooks

When `WEBHOOK_URL` is set, the agent POSTs a JSON event after every task and on
lifecycle changes. This page is the event catalog and shows how to receive them
with the typed helpers in TypeScript and Python.

## Event catalog

Each event has a JSON Schema in
[`docs/schemas/webhook/`](https://github.com/Nodal-stellar/Nodal-AI/tree/main/docs/schemas/webhook)
(`webhook-event.json` is the union of them).

| Event | Sent when | Discriminator | Schema |
|---|---|---|---|
| Task result | After every task, successful or not (or held for approval) | no `event` field; `taskType` is set | `task-result.json` |
| `agent.paused`, `agent.resumed` | An operator pauses or resumes the agent | `event` | `agent-state.json` |
| `mpp.channel_expired` | An MPP payment channel expires | `event` | `mpp-channel-expired.json` |

Unknown extra fields may appear in any event; receivers should ignore them.

## Headers and signature

| Header | Meaning |
|---|---|
| `X-Nodal-Timestamp` | Unix seconds when the delivery was signed |
| `X-Nodal-Signature` | `hex(HMAC-SHA256(secret, "<timestamp>.<raw body>"))`, present when `WEBHOOK_SECRET` is set |
| `X-Nodal-Delivery-Id` | Stable across retries of one delivery; use it to de-duplicate |

Deliveries are retried on 429 and 5xx. Reject timestamps more than 5 minutes off,
and de-duplicate on the delivery id.

## TypeScript

```ts
import express from "express";
import { verifyAndParse, isTaskResult } from "nodal-ai/backend/webhook_events";

const app = express();
// The signature covers the raw bytes, so keep the body raw.
app.post("/nodal", express.raw({ type: "application/json" }), (req, res) => {
  const result = verifyAndParse(req.headers, req.body, process.env.NODAL_WEBHOOK_SECRET!);
  if (!result.ok) return res.status(400).json({ error: result.error });

  const { event } = result;
  if (isTaskResult(event)) console.log(event.taskType, event.success);
  res.sendStatus(204);
});
```

`verifyAndParse` never throws. It returns `{ ok: true, event, deliveryId }` or
`{ ok: false, error }`.

## Python

```python
from flask import Flask, request
from nodal_ai_client import verify_and_parse, WebhookVerificationError, TaskResultEvent

app = Flask(__name__)

@app.post("/nodal")
def nodal():
    try:
        event = verify_and_parse(request.headers, request.get_data(), SECRET)
    except WebhookVerificationError as exc:
        return {"error": str(exc)}, 400
    if isinstance(event, TaskResultEvent):
        print(event.task_type, event.success)
    return "", 204
```

`verify_and_parse` returns a `TaskResultEvent`, `AgentStateEvent` or
`ChannelExpiredEvent` dataclass and raises `WebhookVerificationError` for a bad
signature, a stale timestamp or an unknown body. It uses only the standard library.

## Keeping the types in step

The schemas are the contract. The TypeScript interfaces
(`backend/webhook_events.ts`) and the Python dataclasses
(`clients/python/nodal_ai_client/webhooks.py`) are written to match them; when a
field is added to an event, update the schema and both files together.
