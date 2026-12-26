# {{name}}

An HTTP API that charges per request via x402 on Stellar **{{network}}**.

```bash
npm start                  # http://localhost:4021/premium
```

| Variable       | Default                    |
|----------------|----------------------------|
| `PRICE`        | `0.1`                      |
| `ASSET_CODE`   | `XLM` (set `ASSET_ISSUER` for others, e.g. USDC) |
| `PAY_TO`       | account of `AGENT_SECRET_KEY` |
| `PORT`         | `4021`                     |

Pay it with an `x402-buyer` project: `npm start -- http://localhost:4021/premium`.
