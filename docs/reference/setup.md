---
description: Prerequisites, Docker Compose, dev container, storage, dashboard and test commands for Nodal AI.
---

# Setup, Docker and Testing

## Prerequisites

Before you begin, ensure you have the following installed:

### Required

- **Node.js** 22 or later ([Download](https://nodejs.org/))
- **npm** (comes with Node.js)
- **Git** ([Download](https://git-scm.com/))
- **Rust** toolchain with `wasm32-unknown-unknown` target ([Install via rustup](https://rustup.rs/))
  ```bash
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
  rustup target add wasm32-unknown-unknown
  ```

### Optional

- **Stellar CLI** - For contract deployment and advanced operations
  ```bash
  cargo install stellar-cli
  ```
- **Docker** - For containerized development and testing ([Download](https://www.docker.com/))

### Quick Check

Run the built-in doctor script to verify your environment:

```bash
npm run doctor
```

This checks that all required tools are installed at the correct versions.

## Development & Testing

### Backend (TypeScript)

The `backend/` pillar contains the "Agent Brain." Use it to define tools and manage agent state.

- `npm run build`: Compiles the TypeScript agent core.

### Smart Contracts (Rust/Soroban)

The `contracts/` pillar holds your escrow and payment logic.

- `cd contracts/escrow && cargo test`: Run the suite of Soroban unit tests to ensure contract safety.

### Integration Testing

We use `Vitest` to ensure the entire flow—from AI reasoning to network settlement—works as expected.

- `npm run test:ts`: Executes the `/tests` suite (excluding E2E).
- `npm run test:ui`: Runs the test suite with the interactive Vitest UI.

## Docker

Nodal AI includes a multi-stage Dockerfile and Docker Compose stack for local development, testing, and deployment.

### Running with Docker Compose

1. **Start the local Stellar network and Nodal agent:**

   ```bash
   docker-compose up --build
   ```

   This will spin up:
   - `stellar-quickstart` at `http://localhost:8000` (Horizon) and `http://localhost:8000/soroban/rpc` (Soroban RPC).
   - `agent` which automatically connects to the quickstart services once they are healthy.

2. **Stop the services and clean up containers:**
   ```bash
   docker-compose down
   ```

### Run Tests in Docker

There are two ways to run the test suite in Docker, depending on how much of the stack you need:

**Full stack (`test` profile):** builds and boots `stellar-quickstart` *and* the `agent` HTTP server, then runs the test runner against both. Use this when you need to exercise the running `agent` container itself:

```bash
docker-compose --profile test up --build
```

**Tests only (`test-only` profile):** skips building/booting the `agent` service entirely and only starts `stellar-quickstart` plus the test runner. This is faster and is the recommended default for local iteration and CI, since the test suite talks directly to `stellar-quickstart` and does not require the standalone `agent` server to be running:

```bash
docker-compose --profile test-only up --build --abort-on-container-exit --exit-code-from test-runner-only
```

`--exit-code-from test-runner-only` makes the compose command exit with the test runner's exit code, so CI correctly detects test failures.

### Storage Backends & Migrations

State (spending window, x402 nonces, audit log, agent results) lives in SQLite at `DB_PATH` by default, which suits a single instance. To run several instances against one shared store, set `STORAGE_BACKEND=postgres` and `DATABASE_URL`. The `postgres` profile starts Postgres, a Postgres-backed agent on port 3001 and the shared storage test suite:

The shared SQLite connection sets `journal_mode=WAL`, `busy_timeout=5000` and `foreign_keys=ON` on open (#962), so the health server, SSE polling and the agent contending for the same database file retry instead of failing with `SQLITE_BUSY` under load.

```bash
docker compose --profile postgres up --build agent-postgres
docker compose --profile postgres run --rm test-runner-postgres
```

Schema changes are numbered SQL files in [`backend/db/migrations/`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/backend/db/migrations/) (`postgres/` holds the Postgres equivalents). Pending files are applied at startup inside a transaction and recorded in `schema_version`. To change the schema, add the next `NNN_<name>.sql` for both backends. Never edit a migration that has already shipped.

### Data Retention (#963)

`agent_results`, decided/expired `pending_approvals` and `trigger_events` dedupe rows grow without bound for a long-running agent. A daily job (`backend/retention.ts`, interval set by `RETENTION_JOB_INTERVAL_MS`) deletes rows older than `RETENTION_DAYS_RESULTS`, `RETENTION_DAYS_APPROVALS` and `RETENTION_DAYS_TRIGGER_EVENTS` respectively (all default to 30 days), and opportunistically prunes expired idempotency keys and x402 rate-limit records past their own windows. The hash-chained `audit_log` is never touched — pruning it would break the chain. Run the same sweep on demand, or from an external cron instead of in-process, with:

```bash
npm run db:prune
```

### Visual Dashboard

A web-based dashboard provides real-time monitoring and control of your Nodal agent:

```bash
docker compose --profile dashboard up --build
```

The dashboard runs on port 5173 and includes:
- **Live spending gauge** showing current spend against your limit
- **Task history** with success/failure status
- **Pending approvals** queue with approve/deny actions
- **Pause/Resume button** to halt value-moving tasks during incidents
- **Real-time updates** via SSE stream

See [`apps/dashboard/README.md`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/apps/dashboard/README.md) for full documentation and screenshots.

## Development Environment (Devcontainer & Codespaces)

For zero-setup provisioning, Nodal AI ships a [VS Code Dev Container](https://containers.dev/) configuration in [`.devcontainer/`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/.devcontainer/devcontainer.json). It gives you Node 22 (LTS), the Rust toolchain (with the `wasm32-unknown-unknown` target), and the Stellar CLI, pre-installed, with no local setup required.

**Using VS Code:**

1. Install the [Dev Containers extension](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers).
2. Open the repository in VS Code and select **"Reopen in Container"** when prompted (or run the **Dev Containers: Reopen in Container** command).
3. Wait for [`.devcontainer/post-create.sh`](https://github.com/Nodal-stellar/Nodal-AI/blob/main/.devcontainer/post-create.sh) to finish installing `rustup`, the `wasm32-unknown-unknown` target, `stellar-cli`, and `npm install` — then you're ready to build, test, and run the example scripts.

**Using GitHub Codespaces:**

Open the repository on GitHub and select **Code → Codespaces → Create codespace on main** — the same `.devcontainer/` configuration provisions the Codespace automatically.

The container forwards port `3000` and preinstalls `dbaeumer.vscode-eslint`, `esbenp.prettier-vscode`, `rust-lang.rust-analyzer`, and `tamasfe.even-better-toml` as recommended extensions.

## E2E Tests

End-to-end tests run against the live Stellar testnet (not mocked). They require network access to Friendbot and Soroban RPC.

```bash
npm run test:e2e
```

The E2E suite is excluded from the default `npm run test:ts` / `npm run test:all` runs to keep CI fast. Run it separately before releases or after SDK upgrades.
