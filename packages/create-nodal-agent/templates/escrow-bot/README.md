# {{name}}

Releases a Nodal Soroban escrow on Stellar **{{network}}** once a condition is met.

```bash
ESCROW_CONTRACT_ID=C... CONDITION_URL=https://example.com/delivered npm start
```

- The condition URL must return `{"release": true}` to trigger release.
- `AGENT_SECRET_KEY` must be the escrow's arbiter.
- Runs as a simulation until you set `DRY_RUN=false`.

Deploy an escrow with `npm run deploy:escrow` in the Nodal repo.
