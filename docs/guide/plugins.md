# Plugins: third-party tools from npm

Publish a tool as an npm package named `nodal-tool-<something>` and an operator can
load it without a change to Nodal.

## Install and enable

```bash
npm install nodal-tool-echo          # or: npm install ./examples/plugins/nodal-tool-echo
NODAL_PLUGINS=nodal-tool-echo
NODAL_PLUGIN_ALLOWLIST=nodal-tool-echo:<sha256 of the package's entry file>
```

A plugin loads only if it is in **both** lists. Pinning the SHA-256 of the entry
file (`sha256sum node_modules/nodal-tool-echo/index.js`) is optional but
recommended: a different file is refused until you re-pin it. A plugin that fails any
check is skipped with a log line; the agent still starts. Then run it like any task:

```json
{ "type": "echo", "payload": { "message": "hi" } }
```

## Writing one

`examples/plugins/nodal-tool-echo/` is a template. A plugin exports:

| Field | Meaning |
|---|---|
| `name` | task type, lowercase letters, digits, `_`; must not clash with a built-in |
| `description` | one line shown to humans and LLMs |
| `inputSchema` | a zod schema; payloads are validated before `execute` |
| `valueMoving` | `true` if it can move funds |
| `amountField` | required when `valueMoving`: the payload field holding the amount |
| `execute(input, ctx)` | does the work |

`ctx` has a correlation id, a logger, the network name and
`assertWithinSpendingLimit`. A plugin never gets the signer or the secret key.

## Limits and approvals

For a `valueMoving` plugin the loader calls `ctx.assertWithinSpendingLimit` on the
`amountField` before `execute`, and the task type joins the value-moving set that
the approval gate uses, so spending limits and human approval apply as for built-in
tools. A plugin that moves funds in a way that does not show up in `amountField`
can still not sign anything itself, but it can ask a built-in tool through the
agent; review plugin code before allowing it.

## Trust

A plugin runs inside the agent process with its privileges. The allow-list and the
pinned hash are the whole trust boundary: allow only code you have read. There is no
sandbox.
