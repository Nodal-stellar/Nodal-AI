# {{name}}

Approve or deny a Nodal agent's held payments from Telegram ({{network}}).

1. Create a bot with @BotFather; get your chat id from @userinfobot.
2. Add `AGENT_URL`, `ADMIN_API_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` to `.env`
   (see `.env.example`).
3. `npm start`

Approved payments reply with a block-explorer link. Only the configured chat can decide.
