# Deploying a Nodal agent

All templates default to **testnet**. The only value you must supply is
`AGENT_SECRET_KEY` — a testnet secret key (`S…`). `npm run demo` prints a
funded throwaway one, or create one at <https://lab.stellar.org/account/create>.

Health endpoints served on `HEALTH_PORT` (default 3000):

| Path      | Meaning                                                  |
|-----------|----------------------------------------------------------|
| `/livez`  | Process is up. Never checks remote services.             |
| `/readyz` | Database is reachable — safe to receive traffic.         |
| `/health` | Full check: Horizon, Soroban RPC and database.           |

## Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Nodal-stellar/Nodal-AI)

Uses [`render.yaml`](../render.yaml) (Render only reads Blueprints from the repo
root). Paste your testnet key when prompted; `ADMIN_API_TOKEN` is generated.

## Railway

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/template?template=https://github.com/Nodal-stellar/Nodal-AI)

Build/deploy settings live in [`railway.json`](../railway.json). Railway
templates hold variables separately — copy them from
[`railway.template.env`](./railway.template.env) and attach a volume at `/data`.

## Kubernetes (Helm)

```bash
# Build the image (no public image is published yet)
docker build --target production -t nodal-ai:local .
kind create cluster && kind load docker-image nodal-ai:local   # for kind

kubectl create secret generic nodal-agent --from-literal=AGENT_SECRET_KEY=S...
helm install nodal deploy/helm/nodal-agent \
  --set image.repository=nodal-ai --set image.tag=local --set image.pullPolicy=Never \
  --set secret.existingSecret=nodal-agent
```

See [`values.yaml`](./helm/nodal-agent/values.yaml) for probes, persistence and
resources. Keep `replicaCount: 1` with the default SQLite store; switch to
`STORAGE_BACKEND=postgres` (put `DATABASE_URL` in the Secret) before scaling out.
