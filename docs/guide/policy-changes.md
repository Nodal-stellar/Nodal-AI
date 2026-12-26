# Changing safety settings by chat

Users will ask an assistant to "raise my daily limit to 50". Nodal lets the
assistant **propose** that change, but it only ever takes effect after a human
approves it.

## How it works

1. The planner (or any caller) produces a `policy_change` task whose payload is a
   patch in the shape of `nodal.policy.yaml`:

   ```json
   {
     "type": "policy_change",
     "payload": {
       "patch": { "limits": { "global": "50" } },
       "reason": "Owner asked to raise the daily limit",
       "approver": "alice"
     }
   }
   ```

   `null` removes a key; objects merge; arrays replace.
2. **The agent always holds it for approval.** This is enforced inside the agent
   (`ALWAYS_APPROVAL_TASK_TYPES`), regardless of `APPROVAL_THRESHOLD`, of who
   submitted the task (chat, planner, REST, MCP) and of the MCP payment mode.
   There is no direct-execution path, so MCP cannot bypass it.
3. **The approval shows a diff.** `proposePolicyChange()` computes the diff against
   the current policy and puts it, with a fingerprint of the policy file, in the
   payload that `GET /approvals` returns:

   ```text
   limits.global: "20" -> "50"
   ```

4. **A named approver can be required.** When the payload has an `approver`, only
   that approver (from `APPROVER_TOKENS`) can approve it; anyone else gets a
   policy-violation error. Any approver may still deny it.
5. On approval the change is validated against the policy schema again and
   written atomically to `NODAL_POLICY_FILE` (default `nodal.policy.yaml`). If the
   file changed since the proposal, the change is refused so an approval applies
   exactly the diff that was shown; propose it again.
6. **Audit log.** The approval decision is recorded as usual, and applying the
   change adds an entry with the reason and the full diff.

## Using it from code

```ts
import { proposePolicyChange } from "./backend/policy/policyChange";

const payload = proposePolicyChange({ limits: { global: "50" } }, { approver: "alice", reason: "Raise the limit" });
const held = await agent.run({ type: "policy_change", payload });
// held.pendingApproval === true, held.approvalId is the approval to decide
```

Invalid patches are rejected at proposal time with the schema error.
