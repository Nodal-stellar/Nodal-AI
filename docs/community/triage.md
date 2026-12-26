# Triage guide and label taxonomy

How issues and pull requests are sorted, what each label means, and when
inactive items are closed. Maintainers and contributors use the same
vocabulary so that filtering by label gives predictable results.

## Triage flow

1. **Read it once.** Is it clear, reproducible and in scope? If not, ask one
   specific question and add `question` or leave it unlabeled until answered.
2. **Is it a duplicate?** Link the original, add `duplicate`, close it.
3. **Is it a security issue?** Do not discuss it in public. Point the reporter
   to the private advisory form in `SECURITY.md`, add `security`, and move the
   conversation there.
4. **Label it.** One *type* label, one or more *area* labels, and (for
   contributor-ready work) one `complexity: N` label. See the tables below.
5. **Decide the next step.** Ready to take: add `help wanted` (and
   `good first issue` or `mentor-available` when that fits). Not now: leave a
   short reason. Won't do: add `wontfix` with the reason and close it.

## Labels

### Type: what kind of work it is

| Label | Use it for |
|---|---|
| `bug` | Something behaves differently from what the docs or tests say. |
| `enhancement` | A new capability or an improvement to an existing one. |
| `documentation` | Docs only: guides, reference, comments, examples. |
| `refactor` | Internal change with no behavior change. |
| `performance` | Speed, memory or cost of a code path. |
| `question` | A request for information; prefer Discussions. |
| `security` | Vulnerability or hardening work. Exempt from stale handling. |

### Area: which part of the project it touches

| Label | Use it for |
|---|---|
| `backend` | The agent, server and tools under `backend/`. |
| `contracts` | Soroban contracts under `contracts/`. |
| `ci` | GitHub Actions workflows and CI configuration. |
| `dx` | Contributor and integrator developer experience: tooling, errors, setup. |
| `testing` | Test suites, fixtures and test tooling. |
| `quality` | Linting, types, mutation testing, coverage. |
| `observability` | Logging, metrics, tracing, alerts. |
| `infrastructure` | Docker, deployment and runtime setup. |
| `integration` | Connecting Nodal to another framework or service. |
| `tooling` | Scripts and local tools that are not CI. |
| `error-handling` | Error types, messages and recovery. |
| `stability` | Crashes, races, retries and resource limits. |
| `rust` | Changes to the Rust crates. |
| `community` | Community programs, onboarding and showcase. |
| `promotion` | Outreach and visibility work. |

### Process

| Label | Use it for |
|---|---|
| `good first issue` | Small, well-scoped, safe for a first contribution. |
| `help wanted` | Open for community contributions. |
| `mentor-available` | A named maintainer will answer questions and review. |
| `Stellar Wave` | Part of the Stellar Wave / Drips program. |
| `complexity: 100`, `150`, `200` | Effort and Drips points, see [CONTRIBUTING](../../CONTRIBUTING.md#drips-points-table). |
| `duplicate`, `invalid`, `wontfix` | Reason for closing without a fix. |
| `stale` | Added by the stale workflow; see below. |

Labels added automatically by bots (`dependencies`, `javascript`, `docker`,
`github_actions`) are left as they are.

## Duplicate labels

These pairs meant the same thing and were used inconsistently. The left
label is retired in favor of the right one:

| Retire | Use instead |
|---|---|
| `ci-cd` | `ci` |
| `developer-experience` | `dx` |
| `smart-contracts` | `contracts` |

`scripts/merge-labels.sh` moves every issue and pull request from the old
label to the new one and then deletes the old label. It needs a token with
write access to the repository's labels, so a maintainer runs it:

```bash
scripts/merge-labels.sh            # dry run: prints what it would do
scripts/merge-labels.sh --apply    # does it
```

## Stale issues and pull requests

`.github/workflows/stale.yml` runs daily:

- After **60 days** without activity an item gets the `stale` label and a
  comment asking whether it is still relevant.
- After **30 more days** (90 in total) without a reply it is closed.
- Any new comment or commit removes `stale` and restarts the clock.
- **Never touched:** items labeled `security` or `priority:*`, items with an
  assignee (including Stellar Wave work in progress), and draft pull
  requests.

If an item should stay open without activity, add one of the exempt labels
instead of reopening it every 90 days.
