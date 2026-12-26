---
description: "Try a goal, plan, approve and pay flow on Stellar testnet without setting anything up."
---

# Playground

The playground shows the flow Nodal agents follow: type a goal, check the plan,
approve it, and watch the transaction land on Stellar testnet. It uses throwaway
accounts, so you do not need a wallet or a key.

Run it locally:

```bash
cd apps/playground
npm install
npm start
```

Then open `http://localhost:8080` and try `send 5 XLM to a friend`.

It never uses mainnet, and requests are rate limited. Hosting, configuration and
limits are covered in the
[playground README](https://github.com/Nodal-stellar/Nodal-AI/tree/main/apps/playground).

To build the same flow with your own agent, see
[Planning & Confirmation](./planning.md).
