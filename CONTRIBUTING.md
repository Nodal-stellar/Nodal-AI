# Contributing to Nodal AI

Thank you for your interest in contributing to Nodal AI! This document outlines our contribution workflow and guidelines.

---

## Stellar Wave & Drips Points

Nodal AI participates in the **[Stellar Wave](https://stellar.org/wave)** programme — a developer contribution sprint where every merged PR on a labelled issue earns you **Drips points** that can be redeemed within the Stellar ecosystem.

### What are Drips points?

Drips points are contribution credits issued by the Stellar Development Foundation to reward open-source work. Points are tracked per-contributor and accumulated over each sprint cycle.

### How to earn points

1. **Find a Wave-eligible issue**: Browse the [Issues](https://github.com/Nodal-stellar/Nodal-AI/issues) tab and filter by `good first issue`, `help wanted`, or any issue carrying a `complexity: <score>` label.
2. **Claim the issue**: Comment on it so maintainers can assign it to you and avoid duplicate work.
3. **Submit a PR**: Reference the issue number (`Closes #<number>`) in your PR description. Follow the branch-naming and commit-message conventions below.
4. **Get it merged**: Once your PR passes CI and review, it is merged and your Drips points are recorded.

### Sprint cycle cadence

Stellar Wave runs in **two-week sprints**. Issues labelled for the current sprint are prioritised for review. Check the project board or issue comments for the active sprint tag.

### Finding Wave-eligible issues

| Filter | What it means |
|---|---|
| `good first issue` | Well-scoped, low-complexity tasks ideal for new contributors |
| `mentor-available` | A named maintainer will answer questions and review the PR (see [Mentored starter issues](#mentored-starter-issues)) |
| `help wanted` | Explicitly open for community contributions |
| `complexity: 100` | Small tasks (~1–2 h); earn **100 Drips points** on merge |
| `complexity: 150` | Medium tasks (~3–4 h); earn **150 Drips points** on merge |
| `complexity: 200` | Larger tasks (~5+ h); earn **200 Drips points** on merge |

### Drips points table

| Complexity Score | Estimated effort | Drips points awarded |
|:-:|:-:|:-:|
| 100 | ~1–2 hours | 100 |
| 150 | ~3–4 hours | 150 |
| 200 | ~5+ hours | 200 |

Points are awarded **once per merged PR** on an issue carrying a `complexity` label. A single PR that closes multiple issues earns the sum of their individual scores.


### Mentored starter issues

Good first issues often get taken by experienced contributors or go stale. To keep a few open for newcomers, maintainers post a pinned **Starter issues** list in [Discussions](https://github.com/Nodal-stellar/Nodal-AI/discussions/categories/announcements) every Monday. It has 5–10 open, unassigned issues, each with a named mentor.

**If you are new:** start from the pinned post. Take one starter issue at a time, and mention your mentor on the issue if you are stuck for more than a day. If you have already merged a few PRs here, please leave `mentor-available` issues to first-time contributors.

**If you are a maintainer:**

1. Pick issues that are open, unassigned and small (`complexity: 100`, sometimes `150`). Each one needs a clear "Files likely involved" list.
2. Add the `good first issue` and `mentor-available` labels, then comment `Mentor: @your-handle` on the issue. You are offering to reply within two working days and to review the PR.
3. Generate the post:

   ```bash
   scripts/starter_issues.sh > starter-issues.md   # optional: max issues, default 10
   ```

   The script lists only issues that carry both labels, have no assignee and have a `Mentor:` comment. If an issue has several `Mentor:` comments, the latest one wins.
4. Create an **Announcements** discussion titled `Starter issues — week <YYYY-Www>` from the output. Pin it and unpin the previous week's post.
5. If you can no longer mentor an issue, remove `mentor-available` or comment a new `Mentor:` line naming who takes over. Remove the label when the issue is assigned, so it drops out of the next post.

---

## Stellar Wave Sprint Workflow

We are actively participating in the **Stellar Wave** program! Here's how you can earn Drips points for your contributions:

1. **Find an Issue**: Browse the [Issues](https://github.com/Nodal-stellar/Nodal-AI/issues) tab for tickets tagged `good first issue` (ideal for new contributors) or `help wanted`.
2. **Claim the Issue**: Comment on the issue to let maintainers know you're working on it.
3. **Submit a PR**: Follow the guidelines below and reference the issue in your PR.
4. **Earn Drips Points**: Once your PR is merged, you'll be eligible for Drips points!

If Nodal helps you, please ⭐ [the repo](https://github.com/Nodal-stellar/Nodal-AI). It's optional and has no effect on points or reviews.

---

## Your first PR in 5 minutes

1. **Fork and clone** (needs the [GitHub CLI](https://cli.github.com/)):

   ```bash
   gh repo fork Nodal-stellar/Nodal-AI --clone && cd Nodal-AI
   ```

   Or skip local setup: [Open in GitHub Codespaces](https://codespaces.new/Nodal-stellar/Nodal-AI) (installs Node, Rust and the Stellar CLI for you).

2. **Pick an issue:** browse the [good first issues](https://github.com/Nodal-stellar/Nodal-AI/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee) nobody has claimed, and comment "I'll take this".

3. **Branch, install and change:**

   ```bash
   git checkout -b docs/<issue-number>-short-description
   npm install --legacy-peer-deps
   ```

4. **Check your change:** `npm run test:ts` for code, `npm run docs:build` for docs, and `npm run format:check`.

5. **Commit and push:**

   ```bash
   git commit -m "docs: short description"
   git push -u origin HEAD
   ```

6. **Open the PR** from your fork. The [PR template](./.github/PULL_REQUEST_TEMPLATE.md) loads automatically; write `Closes #<issue-number>` in it.

Review times are not guaranteed. If a maintainer hasn't replied after a week, leave a polite comment on the PR.

---

## Branch Naming

Please use these prefixes for your branches:
- `feat/<description>`: New features
- `fix/<description>`: Bug fixes
- `docs/<description>`: Documentation updates
- `test/<description>`: Test additions or improvements
- `refactor/<description>`: Code refactoring

Example:
```bash
git checkout -b feat/33-add-dev-env-validation
```

---

## Commit Message Format

We follow the **Conventional Commits** specification. Your commit messages should be structured like this:

```
<type>(<scope>): <description>
```

Examples:
- `feat(#33): Add environment validation to dev.sh`
- `fix: Handle RPC timeouts gracefully`
- `docs: Update CONTRIBUTING.md with branch naming rules`
- `test: Add coverage for x402 payment tool`

---

## Translations

Translated quickstarts live in [`docs/i18n/`](./docs/i18n/) (fr, es, pt-BR, ha). The English [README](./README.md) is the source of truth. When you change the README's "Why Nodal AI?" or "Quick Start" sections, update the translations in the same PR, or open an issue listing the languages that are behind. Translations should be reviewed by a native speaker before merging.

---

## Pull Request Checklist

Before submitting your PR, make sure:
- ✅ All tests pass (`npm run test:all` and `cargo test --manifest-path contracts/escrow/Cargo.toml`)
- ✅ TypeScript compiles cleanly (`npm run build` and `tsc --noEmit`)
- ✅ Linting passes (`npm run lint`)
- ✅ No npm or Cargo vulnerabilities introduced (`npm run audit`)
- ✅ All tests pass (`npm run test:all`, which runs `cargo test` for the escrow contract and the TypeScript suite)
- ✅ TypeScript compiles cleanly (`tsc --noEmit`)
- ✅ Linting passes (`npm run lint`)
- ✅ Formatting passes (`npm run format:check`) — run `npm run format` to auto-fix
- ✅ No secrets or private keys are in the diff
- ✅ You've referenced the issue number in your PR description
- ✅ Your branch is up to date with `main` (required by branch protection)

---

## Development Workflow

1. **Check Issues**: Browse the [Issues](https://github.com/Nodal-stellar/Nodal-AI/issues) tab for tickets tagged `good first issue` or `help wanted`.

2. **Create a Feature Branch**:
   ```bash
   git checkout -b feat/<issue-number>-<description>
   # Example: git checkout -b feat/30-github-actions-ci
   ```

3. **Make Your Changes**:
   - Follow the project structure in `README.md`
   - Ensure all tests pass: `npm run test:all`
   - Run the linter: `npm run lint`
   - Check formatting: `npm run format:check` (or `npm run format` to auto-fix)
   - For TypeScript changes, compile: `npm run build`
   - For Rust changes, test: `cargo test --manifest-path contracts/escrow/Cargo.toml`

4. **Commit with Clear Messages**:
   ```bash
   git commit -m "feat(#30): Add GitHub Actions CI workflow"
   ```

5. **Push and Open a Pull Request**:
   ```bash
   git push origin feat/<issue-number>-<description>
   ```

### Snapshot Tests

Vitest snapshot tests (e.g., `tests/__snapshots__/agent.test.ts.snap`) lock down the serialization contracts and payload shapes of `AgentResult` across tools to prevent breaking webhook consumers.

When your changes intentionally alter an output shape:
- Update snapshots intentionally using `npm run test:ts -- -u` or `npx vitest run -u <path-to-test>`.
- Review the diff in `tests/__snapshots__/*.snap` to ensure all modified fields are intentional and backwards-compatible.
- **Never update snapshots blindly** just to make tests pass; always commit the updated snapshots with your PR.

### Mutation & Fuzz Testing

Two optional quality tools go beyond the standard suite. Neither runs in CI by default — run them locally when you touch the code they target.

**Mutation testing** (`npm run test:mutation`) runs [Stryker](https://stryker-mutator.io/) against the TypeScript suite using `stryker.config.mjs`. Stryker mutates your source (flipping comparisons, removing conditionals, altering return values) and re-runs the tests to see whether they catch the change. A surviving mutant means a test gap. This is most valuable on **validation-heavy code** — Zod schemas and payment math — where a subtly wrong boundary or arithmetic branch can slip past tests that only assert the happy path. Run it when you add or change validation rules, amount/limit calculations, or anything in the payment tools, and use the surviving-mutant report to add the missing assertions.

**Fuzz testing** (`npm run test:fuzz`) runs the property-based tests under `tests/fuzz/` with Vitest. These feed randomized and edge-case inputs (malformed payloads, extreme amounts, boundary values) into the same validation and payment paths to surface crashes, unhandled rejections, and schema inputs that should be rejected but aren't. Run it when you change input schemas, parsing, or numeric handling, and add a fuzz case whenever you fix a bug that a random input could have caught.

---

## Adding a New Tool

The most common contribution to this repo is adding a new tool to the agent (e.g. a new Stellar operation). Follow this checklist rather than reverse-engineering the pattern from existing tools:

1. **Create `backend/tools/YourTool.ts`** with a Zod input schema, a class with an `execute()` (or similarly-named) method, and JSDoc on the exported schema/class. Look at `backend/tools/StellarPaymentTool.ts` for the shape: exported `YourToolInputSchema`, an inferred `YourToolInput` type, and a class that validates its input with `YourToolInputSchema.parse(rawInput)` before doing anything else.
2. **Add a new task type** to the `TaskType` union in `backend/agent.ts` (e.g. `"your_task"`).
3. **Import and instantiate your tool** in the `PayFiAgent` constructor in `backend/agent.ts`, alongside the existing tool instances (`paymentTool`, `sorobanTool`, `x402Tool`, etc.).
4. **Add a `case "your_task":`** to the `switch` in `PayFiAgent.run()` (`backend/agent.ts`) that delegates to your tool's execute method, matching the existing cases (`"stellar_payment"`, `"soroban_invoke"`, `"x402_respond"`, ...).
5. **Add a mock for your tool** in every test file's `vi.mock("../backend/tools/YourTool")` block that exercises `agent.ts` (e.g. wherever `PayFiAgent`/`run()` is tested), so agent-level tests don't hit the real network.
6. **Create `tests/your_tool.test.ts`** covering input validation (schema edge cases), the happy path, and network/error handling — see `tests/payment.test.ts` for the expected level of coverage (validation, happy path, network errors, retry exhaustion, state verification).
7. **Add an entry to the README's [API Reference](./README.md#api-reference) table** (`TaskType` union and the `PayFiAgent` method table) describing the new task type.
8. **Update [ARCHITECTURE.md](./ARCHITECTURE.md)'s** tool list and task-routing diagram/description so the new tool shows up alongside the others.

---

## Automated Checks

All pull requests are automatically validated by GitHub Actions. The CI workflow (`.github/workflows/ci.yml`) runs the following jobs, **all of which are required status checks** on `main` (see Branch Protection Rules above):

| Job | Command | Requirement |
|-----|---------|-------------|
| **Build** | `npm run build` | TypeScript must compile with zero errors |
| **Merge sanity** | `merge-sanity` job | No conflict markers, invalid JSON/TOML, or unparsable TypeScript |
| **Lint** | `npm run lint` | ESLint must report zero errors |
| **Test** | `npm run test:all` | All TypeScript and Rust tests must pass |
| **Test Rust** | `cargo test` | Soroban contract tests must pass |
| **Lint Rust** | `cargo clippy` + `cargo fmt --check` | No Clippy warnings or formatting issues |
| **Audit npm** | `npm run audit` | No high or critical npm vulnerabilities |
| **Audit Rust** | `cargo audit` | No Cargo dependency advisories |

All jobs **must pass** before your PR can be merged. A PR with a failing `build` job (e.g. TypeScript type errors) cannot be merged regardless of approvals.

If you change dependencies, regenerate `package-lock.json` with Node 22 (`rm package-lock.json && npm install`) and commit it with `package.json`. The `merge-sanity` job fails if either file is not valid JSON.

---

## Local Git Hooks

This repository uses **Husky** to enforce code quality through local git hooks. These hooks run automatically before key git operations:

### Pre-Commit Hook (`.husky/pre-commit`)

Runs `scan-secrets.sh` to prevent accidental commits of sensitive data (API keys, private keys, etc.).

### Pre-Push Hook (`.husky/pre-push`)

**NEW**: Runs `npm test` automatically before allowing pushes to the remote repository.

This prevents broken tests from being pushed and failing only during CI checks. If your tests fail locally, the push is blocked with output showing which tests failed. Fix the failing tests and try pushing again.

**To bypass** (not recommended):
```bash
git push --no-verify
```

---

## Branch Protection Rules

> **Maintainer task (issue #727):** The rules below **must** be active on `main` before any further PRs are merged. Recent merges (#712–#714) landed while `tsc --noEmit` was failing because branch protection was not enforced. The rules prevent this from happening again.

Repository maintainers must enable the following branch protection rules on `main`:

### Required status checks

All of the following CI jobs **must** be added as required status checks and must pass before a PR can be merged:

| CI job | Command | What it checks |
|--------|---------|----------------|
| `build` | `npm run build` | TypeScript compiles without errors (`tsc`) |
| `merge-sanity` | `git grep` markers, JSON/TOML parse, `npx tsc --noEmit` | No conflict markers, invalid JSON/TOML, or unparsable TypeScript |
| `lint` | `npm run lint` | ESLint passes for `backend/**/*.ts` and `tests/**/*.ts` |
| `test` | `npm run test:all` | Full TypeScript + Rust test suites |
| `test-rust` | `cargo test` | Soroban contract unit tests |
| `lint-rust` | `cargo clippy` + `cargo fmt --check` | Rust code quality |
| `audit-npm` | `npm run audit` | No high/critical npm vulnerabilities |
| `audit-rust` | `cargo audit` | No Cargo dependency advisories |

### Additional required rules

- **Require branches to be up to date before merging** — a PR must include all commits on `main` before the merge button is enabled. This prevents a PR that passes CI on a stale base from landing while main has moved to a broken state.
- **Require a pull request before merging** — direct pushes to `main` are blocked; all changes must go through a PR.
- **Dismiss stale pull request approvals when new commits are pushed** — an approval on an old revision cannot satisfy the review requirement.
- **Require at least 1 approving review** (recommended).

### How to configure

1. Go to **Settings** → **Branches** → **Branch protection rules**
2. Click **Add rule**, set branch name pattern to `main`
3. Enable:
   - ☑ **Require a pull request before merging**
   - ☑ **Require status checks to pass before merging**
     - ☑ **Require branches to be up to date before merging**
     - Search for and add each job name: `build`, `merge-sanity`, `lint`, `test`, `test-rust`, `lint-rust`, `audit-npm`, `audit-rust`
   - ☑ **Dismiss stale pull request approvals when new commits are pushed**
4. Click **Save changes**

> **Note:** Status check names must exactly match the `jobs.<id>` keys in `.github/workflows/ci.yml`. If you rename a job, update the branch protection rule accordingly.

---

## Code Style

- **TypeScript**: Follow ESLint rules defined in `.eslintrc.cjs`
- **Rust**: Follow standard `cargo fmt` and Clippy recommendations
- **Env Access**: Always use `backend/config.ts` for environment variables, never `process.env` directly in tool code

---

## Dependency Auditing

To check for vulnerabilities in dependencies:
- **npm dependencies**: `npm run audit`
- **Fix vulnerabilities**: `npm audit fix` (use with caution)
- **Rust dependencies**: `cargo audit` (requires `cargo-audit` to be installed)

---

## Security

- Never commit sensitive credentials (private keys, API tokens, etc.)
- All secrets must be managed via environment variables
- Refer to [backend/config.ts](./backend/config.ts) for the canonical vault of config validation

---

## Contributor Credit

We credit contributors with [all-contributors](https://allcontributors.org). To add someone, comment on an issue or PR:

```text
@all-contributors please add @username for code, doc, test
```

The bot opens a PR that updates `.all-contributorsrc` and the grids in `README.md` and `docs/contributors.md`. See the [contribution types](https://allcontributors.org/docs/en/emoji-key). To rebuild the grids by hand, run `npx all-contributors-cli@6.26.1 generate`.

### Release notes

Every GitHub release lists the merged PRs with their authors, plus a **New Contributors** section for first-time contributors. Sections come from PR labels (see [`.github/release.yml`](.github/release.yml)), so a PR labelled `bug` appears under *Bug fixes*, `enhancement` under *Features*, and so on. Unlabelled PRs appear under *Other changes*; `duplicate`, `invalid` and `wontfix` PRs are left out.

---

## Code of Conduct

We are committed to providing a welcoming and inclusive environment for all contributors. Please:
- Be respectful and considerate of others
- Use inclusive language
- Accept constructive feedback gracefully
- Focus on what is best for the community

---

## Reviewing

What reviewers check, how to give feedback and the response-time goals are in
[docs/community/reviewing.md](docs/community/reviewing.md).

## Triage and labels

How issues are triaged, what each label means, and the stale-issue policy are
in [docs/community/triage.md](docs/community/triage.md).

## Questions?

Ask in [Discussions](https://github.com/Nodal-stellar/Nodal-AI/discussions) under **Q&A**. Share what you built in **Show and tell**, and early ideas in **Ideas**. Use issues for bugs and concrete feature requests.

---
- **Build**: Compiles TypeScript with `npm run build`
- **Lint**: Enforces code style with `npm run lint` and formatting with `npm run format:check`
- **Test**: Runs the Rust contract tests and the TypeScript suite with `npm run test:all`
- **Test Rust**: Validates Soroban contracts with `

/* … truncated 8272 chars — edit only what you need near the top … */
