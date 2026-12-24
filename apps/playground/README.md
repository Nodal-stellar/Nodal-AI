# Nodal AI Playground

A small testnet-only web app: type a goal, preview the plan, approve it, and
watch the transaction land.

```bash
cd apps/playground
npm install
npm start        # http://localhost:8080
```

## Configuration

Everything is optional. Without the three `LLM_*` variables, a rule-based mock
planner is used; it is also the fallback when the LLM fails.

| Variable | Purpose |
|---|---|
| `LLM_URL` | OpenAI-compatible chat completions URL |
| `LLM_API_KEY` | Key for that API |
| `LLM_MODEL` | Model name |
| `PORT` | Defaults to `8080` |
| `TRUST_PROXY_HOPS` | Number of reverse proxies in front of the app. Set it when hosting, or every visitor shares one rate limit |

## Safety

- **Testnet only.** The Horizon URL and network passphrase are constants in
  `src/testnet.ts`. No variable changes them.
- **Throwaway accounts.** Each session gets two Friendbot-funded accounts, held
  in memory for 30 minutes. The app has no account of its own.
- **Approval.** The server stores the plan and runs it once. The browser
  approves it by id and cannot change it.
- **Limits per hour.** Sessions: 5 per IP, 200 in total. Plans: 30 and 1,000.
  Approvals: 15 and 500. A plan is at most 3 payments of 100 XLM.

Sessions and limits live in memory, so run exactly one instance.

## Deployment

`.github/workflows/playground.yml` deploys to Fly.io when `main` changes this
folder. A maintainer needs to do this once:

1. Create the app, and change the name in `fly.toml` if `nodal-playground` is taken.
2. Add the repository secret `FLY_API_TOKEN`.
3. Set the repository variable `PLAYGROUND_DEPLOY` to `true`.
4. Optionally run `fly secrets set LLM_URL=… LLM_API_KEY=… LLM_MODEL=…`.
