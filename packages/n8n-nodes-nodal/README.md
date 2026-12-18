# n8n-nodes-nodal

[n8n](https://n8n.io) community nodes for [Nodal AI](https://github.com/Nodal-stellar/Nodal-AI):
add **pay**, **check balance** and **wait for approval** steps to your
workflows without writing code. Every payment still goes through the agent's
spending limits, policy and human-approval rules.

## Nodes

### Nodal

| Resource | Operations |
| :--- | :--- |
| Task | **Pay** (Stellar payment, optional *Wait for Approval*), **Check Balance**, **Run Task** (any task type + JSON payload) |
| Approval | **List Pending**, **Approve**, **Deny**, **Wait for Decision** |
| Agent | **Get Spending**, **Get Recent Results**, **Pause**, **Resume** |

When the agent holds a payment for approval, *Pay* returns
`status: "pending_approval"` with the `approvalId`, so the next step can
notify someone, wait, or decide.

### Nodal Trigger

Starts a workflow when the agent sends a webhook: a payment held for approval,
a task that succeeded, or a task that failed. Signatures
(`X-Nodal-Signature`) are checked against the credential's *Webhook Secret*.

## Install

In n8n: **Settings → Community Nodes → Install** → `n8n-nodes-nodal`.

Self-hosted from source:

```bash
cd packages/n8n-nodes-nodal
npm install && npm run build
mkdir -p ~/.n8n/custom && cd ~/.n8n/custom && npm install /path/to/Nodal-AI/packages/n8n-nodes-nodal
```

## Credentials (Nodal API)

| Field | Agent setting |
| :--- | :--- |
| API URL | the agent HTTP server, e.g. `http://localhost:3000` (`HEALTH_PORT`) |
| API Token | `ADMIN_API_TOKEN` (or a named `APPROVER_TOKENS` token for approvals) |
| MCP URL | MCP HTTP endpoint, e.g. `http://localhost:3001/mcp` (`MCP_TRANSPORT=http`) |
| MCP Token | `MCP_API_TOKEN` |
| Webhook Secret | `WEBHOOK_SECRET` (for Nodal Trigger) |

Payments over MCP need `MCP_ALLOW_PAYMENTS=true` on the agent.

## Try it against a local agent

1. Start the agent on testnet with `ADMIN_API_TOKEN`, `MCP_TRANSPORT=http`,
   `MCP_API_TOKEN`, `MCP_ALLOW_PAYMENTS=true` and a low `APPROVAL_THRESHOLD`.
2. Run n8n locally (`npx n8n`) with this package installed, create the
   *Nodal API* credential and click **Test** (it calls `GET /spending`).
3. Workflow: *Manual Trigger → Nodal (Task: Pay, Wait for Approval on)*.
   Pay above the threshold, approve it from the dashboard, Telegram or
   `POST /approvals/:id`, and the node outputs `decision: "approved"`.
4. For events, set the agent's `WEBHOOK_URL` to the *Nodal Trigger* production URL.

## Publishing

```bash
npm run build
npm publish --access public
```

Then submit for n8n verification at <https://docs.n8n.io/integrations/creating-nodes/deploy/submit-community-nodes/>.
The package carries the required `n8n-community-node-package` keyword.
