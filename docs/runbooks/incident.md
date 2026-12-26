# Incident Response Runbook

Use this runbook when a key or token leaks, or when the agent moves funds it should not. Work through the steps in order. **Contain first; investigate later.**

The examples assume the health server on `http://localhost:3000` (`HEALTH_PORT`), mainnet, and these shell variables:

```bash
export NODAL=http://localhost:3000
export ADMIN_API_TOKEN=...        # current admin token
export AGENT_PUBLIC_KEY=G...      # agent account
export HORIZON=https://horizon.stellar.org
```

| Step | Goal |
| --- | --- |
| [1. Detect](#_1-detect) | Confirm the incident and note the start time |
| [2. Contain](#_2-contain) | Stop every value-moving path |
| [3. Rotate](#_3-rotate) | Replace every credential that may be exposed |
| [4. Verify](#_4-verify) | Prove the audit log is intact |
| [5. Reconcile](#_5-reconcile) | Match agent records against the ledger |
| [6. Communicate](#_6-communicate) | Tell the people who need to know |

## 1. Detect

Signals that should start this runbook:

- A spending alert (`ALERT_SPENDING_THRESHOLDS`) arrives on `ALERT_WEBHOOK_URL`, `ALERT_SLACK_WEBHOOK_URL` or `ALERT_DISCORD_WEBHOOK_URL`.
- `nodal_spending_window_total` jumps, or `nodal_tasks_total` shows value-moving tasks nobody requested.
- Payments from the agent account that do not appear in `/status`.
- A secret appears in a log, commit, ticket or chat.

Check the current state:

```bash
curl -s -H "Authorization: Bearer $ADMIN_API_TOKEN" $NODAL/spending
curl -s -H "Authorization: Bearer $ADMIN_API_TOKEN" $NODAL/metrics | grep -E 'nodal_(spending_window_total|tasks_total)'
curl -s "$HORIZON/accounts/$AGENT_PUBLIC_KEY/payments?order=desc&limit=20"
```

Write down the time you first saw the problem. Step 5 needs it.

## 2. Contain

**2a. Pause the agent.** The kill switch stops every value-moving task. Health checks and read-only tasks keep working. Other instances sharing the same store pick up the pause within `KILL_SWITCH_SYNC_INTERVAL_MS` (2 s by default).

```bash
curl -X POST -H "Authorization: Bearer $ADMIN_API_TOKEN" $NODAL/admin/pause
```

If the API is unreachable or the token is compromised, restart with the agent paused. The paused state is persisted, so it survives later restarts until you resume.

```bash
PAUSED=true node dist/backend/index.js   # or set PAUSED=true in the deployment env and redeploy
```

**2b. Deny pending approvals.** Held tasks would run once the agent resumes.

```bash
curl -s -H "Authorization: Bearer $ADMIN_API_TOKEN" $NODAL/approvals
curl -X POST -H "Authorization: Bearer $ADMIN_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"decision":"deny"}' $NODAL/approvals/<id>
```

**2c. Disable triggers and MCP payments.** Set these in the deployment environment, then restart:

```bash
TRIGGER_ALLOW_PAYMENTS=false
MCP_ALLOW_PAYMENTS=false
```

Stop the MCP server if it runs as its own process:

```bash
pkill -f 'backend/mcp/index'
```

**2d. Freeze the on-chain policy account** (only if `AGENT_POLICY_ACCOUNT` is set). The owner lowers the limit to the minimum, so even a leaked agent key can spend almost nothing:

```bash
stellar contract invoke --id $AGENT_POLICY_ACCOUNT --source policy-owner --network mainnet \
  -- set_policy --limit 1 --window 86400
```

## 3. Rotate

Rotate every credential that may be exposed. When in doubt, rotate it.

**Agent key, `SIGNER_BACKEND=local`.** Follow [Key Rotation](../../SECURITY.md#key-rotation-stellar-agent-keypair) in SECURITY.md: generate a new keypair, add it as a signer with the old key, switch the agent to it, then remove the old signer. During an incident, do the last step as soon as the new key has signed one transaction. Until then the leaked key can still sign.

```bash
node -e "const { Keypair } = require('@stellar/stellar-sdk'); const kp = Keypair.random(); console.log('Public:', kp.publicKey()); console.log('Secret:', kp.secret());"
curl -s "$HORIZON/accounts/$AGENT_PUBLIC_KEY" | grep -A3 '"signers"'   # confirm the old key is gone
```

Set the new secret in `AGENT_SECRET_KEY`, or update the secret behind `AGENT_SECRET_KEY_ARN`:

```bash
aws secretsmanager put-secret-value --secret-id <AGENT_SECRET_KEY_ARN> \
  --secret-string "S..."   # the new secret key
```

**Agent key, `SIGNER_BACKEND=vault`.** Create a new non-exportable transit key, then point the agent at it. The new key has a new address. Fund it, then move the funds from the old account.

```bash
vault write -f transit/keys/nodal-agent-v2 type=ed25519 exportable=false
# update nodal-signer.hcl to the new key path, then:
vault policy write nodal-signer nodal-signer.hcl
# set VAULT_TRANSIT_KEY=nodal-agent-v2
```

**Vault token.** Revoke the leaked token and issue a new one with the signer policy:

```bash
vault token revoke <leaked-token>
vault token create -policy=nodal-signer -period=24h      # set as VAULT_TOKEN
```

**Admin, MCP and webhook tokens.** Generate new values, update the environment, and restart. The old values stop working at restart.

```bash
openssl rand -hex 32   # ADMIN_API_TOKEN
openssl rand -hex 32   # MCP_API_TOKEN
openssl rand -hex 32   # WEBHOOK_SECRET (share the new value with webhook receivers)
```

**Approver tokens.** Issue a new raw token per approver and store only its hash in `APPROVER_TOKENS` (`name:sha256hex,...`):

```bash
TOKEN=$(openssl rand -hex 32)
printf '%s' "$TOKEN" | sha256sum
```

**Policy key.** The policy contract cannot change its agent key in place. Deploy a new policy account bound to the new agent key, move the funds, and point the agent at it:

```bash
npm run deploy:policy -- --network mainnet --release <tag> --expected-hash <64-hex> --confirm-mainnet
stellar contract invoke --id <NEW_POLICY_ID> --source policy-owner --network mainnet \
  -- init --agent_key <new-agent-ed25519-hex> --owner <owner-G-address> \
  --token <token-C-address> --limit <limit> --window <seconds>
stellar contract invoke --id $AGENT_POLICY_ACCOUNT --source policy-owner --network mainnet \
  -- owner_withdraw --to <NEW_POLICY_ID> --amount <amount>
# set AGENT_POLICY_ACCOUNT=<NEW_POLICY_ID>
```

If the policy **owner** key leaked, treat the policy account as lost: withdraw with `owner_withdraw` before the attacker does, then deploy a new one with a new owner.

## 4. Verify

Check that nobody altered the audit log. The command exits non-zero at the first row that was modified, removed or reordered.

```bash
npm run audit:verify                 # uses DB_PATH, default ./agent.db
npm run audit:verify -- /path/to/agent.db
```

Keep a copy of the database before any cleanup:

```bash
cp ./agent.db ./agent.db.incident-$(date +%Y%m%d%H%M)
```

## 5. Reconcile

Compare what the agent recorded with what the ledger shows, starting from the time you noted in step 1.

```bash
# What the agent thinks it did
curl -s -H "Authorization: Bearer $ADMIN_API_TOKEN" "$NODAL/status?limit=100"
curl -s -H "Authorization: Bearer $ADMIN_API_TOKEN" $NODAL/spending

# What actually happened on-chain
curl -s "$HORIZON/accounts/$AGENT_PUBLIC_KEY/payments?order=desc&limit=200"
curl -s "$HORIZON/accounts/$AGENT_PUBLIC_KEY/transactions?order=desc&limit=200"
```

For each ledger payment, find the matching result in `/status` by transaction hash. A payment with no matching result was not sent by the agent and confirms a key compromise. Record every unmatched payment with hash, amount, asset and destination.

When the cause is fixed and every credential is rotated, resume:

```bash
curl -X POST -H "Authorization: Bearer $NEW_ADMIN_API_TOKEN" $NODAL/admin/resume
```

## 6. Communicate

- Tell the maintainers right away through a [private security advisory](https://github.com/Nodal-stellar/Nodal-AI/security/advisories/new). Do not open a public issue.
- Tell webhook receivers about the new `WEBHOOK_SECRET`, and MCP or API clients about their new tokens.
- If user funds were affected, tell the affected users. Include what happened, the time window, the amounts, and what changed.
- Within five business days, write a post-incident review: timeline, root cause, the unmatched payments from step 5, and follow-up actions.
