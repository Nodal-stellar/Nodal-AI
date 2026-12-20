# Run traces

Every request the agent runs has a correlation id. The dashboard's **Trace**
button (on a pending approval, or on a task in the history) shows that run as a
timeline: queued, started, held for approval, retried, transaction submitted and
confirmed, then completed or failed with the reason.

Plans, MCP calls, triggers and HTTP requests all go through the same agent and
share this id, so they all appear the same way.

## API

- `GET /traces` (Bearer): recent runs, newest first.
- `GET /traces/:id` (Bearer): the timeline for a correlation id, or for an
  approval id that belongs to one.

## What is kept

Only metadata: the event, the task type, the outcome, the error text, the
approval id and the transaction hash. Task payloads and results are **not**
stored, so a trace cannot show a recipient, memo or secret. Traces are kept in
memory (newest 500 runs, 200 entries each) and are gone after a restart.

## Not covered

Planner steps (the original request and the plan text) and guardrail rule names
are not recorded yet: a guardrail refusal appears as a failed task with its error
message, and a held task as "Held for approval".
