# Chat Approvals (Telegram, Slack, Discord)

When a payment is held for [approval](./approvals.md), Nodal can ask you in
chat instead of making you open the dashboard. Each message shows the
**amount, asset, destination and memo** with **Approve** / **Deny** buttons.
A decision made from chat goes through the same path as `POST /approvals/:id`:

- the task executes **at most once**, however many times the button is pressed;
- multi-approver rules (`APPROVAL_MULTI_APPROVER_THRESHOLD`) still apply — a
  press records a vote until enough approvers have voted;
- the decider is written to the audit log (`approval_decided`, actor = the
  approver's name).

All three platforms call back into the agent's HTTP server (the same port as
`/health`), so it must be reachable over **HTTPS** from the internet — e.g.
behind your reverse proxy, or with a tunnel such as `cloudflared` while testing.

## Common setup

Every button carries an HMAC-signed token that binds the approval id to the
decision, so a forged callback is rejected before it reaches the agent.

```bash
CHAT_APPROVAL_SIGNING_SECRET=$(openssl rand -hex 32)   # required, >= 32 chars
```

No chat integration is enabled without it.

## Telegram

1. Create a bot with [@BotFather](https://t.me/BotFather) (`/newbot`) and copy the token.
2. Send the bot a message (or add it to a group), then find the chat id:
   `curl https://api.telegram.org/bot<TOKEN>/getUpdates` → `message.chat.id`
   (group ids are negative).
3. Configure:

   ```bash
   TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
   TELEGRAM_ALLOWED_CHAT_IDS=123456789          # comma-separated
   TELEGRAM_WEBHOOK_SECRET=$(openssl rand -hex 24)
   # Optional: only these Telegram users may decide, recorded under these names
   TELEGRAM_APPROVERS=123456789:alice
   ```

4. Point the bot at your agent:

   ```bash
   curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d url=https://agent.example.com/integrations/telegram/webhook \
     -d secret_token=$TELEGRAM_WEBHOOK_SECRET \
     -d 'allowed_updates=["callback_query"]'
   ```

Callbacks from chats outside `TELEGRAM_ALLOWED_CHAT_IDS` are ignored, and
requests without the webhook secret header are rejected with 401. Without
`TELEGRAM_APPROVERS`, the decider is recorded as `telegram:<user id>`.

## Slack

1. Create an app at <https://api.slack.com/apps>.
2. **OAuth & Permissions** → bot scope `chat:write`; install it and copy the
   `xoxb-` token. Invite the bot to the approvals channel.
3. **Interactivity & Shortcuts** → enable, Request URL
   `https://agent.example.com/integrations/slack/interactions`.
4. **Basic Information** → copy the *Signing Secret*.
5. Configure:

   ```bash
   SLACK_BOT_TOKEN=xoxb-...
   SLACK_SIGNING_SECRET=...
   SLACK_APPROVAL_CHANNEL=C0123456789
   # Slack member id → approver name (#954). Unmapped users cannot decide.
   SLACK_APPROVERS=U0123ABCD:alice,U0456EFGH:bob
   ```

Requests are verified with Slack's `v0` signature and rejected if the
timestamp is more than 5 minutes old.

## Discord

1. Create an application at <https://discord.com/developers/applications>,
   add a **Bot**, copy its token, and invite it to your server with the
   *Send Messages* permission.
2. **General Information** → copy the *Public Key* and set
   **Interactions Endpoint URL** to
   `https://agent.example.com/integrations/discord/interactions`
   (Discord sends a signed PING to verify it — the agent must be running).
3. Configure:

   ```bash
   DISCORD_BOT_TOKEN=...
   DISCORD_PUBLIC_KEY=<64 hex chars>
   DISCORD_APPROVAL_CHANNEL_ID=123456789012345678
   # Discord user id → approver name (#954). Unmapped users cannot decide.
   DISCORD_APPROVERS=123456789012345678:alice
   ```

Requests are verified with the application's Ed25519 key.

## Routes

| Route | Authenticated by |
| :--- | :--- |
| `POST /integrations/telegram/webhook` | `X-Telegram-Bot-Api-Secret-Token` + chat allow-list |
| `POST /integrations/slack/interactions` | Slack signing secret |
| `POST /integrations/discord/interactions` | Ed25519 signature |

Each route answers immediately and processes the decision in the background,
so the platforms' 3-second deadlines are met even when a payment is submitted;
the chat message is then updated with the outcome. Routes for platforms that
are not configured return 404.

## Custom channels

Anything implementing `ApprovalChannel` from `backend/chat_approvals.ts` can be
registered with `registerApprovalChannel()` to receive every new pending
approval.
