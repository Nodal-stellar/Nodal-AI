# {{name}}

An agent that pays x402-paywalled APIs on Stellar **{{network}}**.

```bash
npm start -- http://localhost:4021/premium   # e.g. an x402-seller-api project
```

`MAX_PRICE` (default `1`) caps what the script will pay per request; the Nodal
agent's own spending limits and approval thresholds apply on top
(`AGENT_SPENDING_LIMIT`, `APPROVAL_THRESHOLD` — see the Nodal docs).

Payments carry a link to the transaction on stellar.expert.
