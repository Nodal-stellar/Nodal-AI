# Reviewer guide

For maintainers and anyone reviewing a pull request. For contributors: this
page is what a reviewer will look at, so you can check your own PR against it.

## Response-time goals

| Event | Goal |
|---|---|
| First response to a new pull request (a review, a question or a request for changes) | **3 working days** |
| Follow-up after the author pushes changes or answers | 3 working days |
| Security-sensitive changes (see [CODEOWNERS](../../.github/CODEOWNERS)) | Same goal, but never merged without an owner review |

These are goals, not guarantees. If a PR has had no response after 3 working
days, comment `@`-mentioning the area owner from CODEOWNERS, or ask in the
contributors channel. A PR that is waiting on the author for 60 days is
handled by the [stale policy](triage.md#stale-issues-and-pull-requests).

## Requesting review

- Open the PR against `main` with the template filled in, and link the issue
  with `Closes #N`.
- CODEOWNERS requests review automatically for the areas you touched. You do
  not need to tag anyone for the first response.
- Mark the PR ready only when CI is green; keep it a draft while you work.
- One PR per issue group is fine, but keep each commit focused so it can be
  reviewed on its own.

## What to check

| Area | Questions |
|---|---|
| **Does it do what the issue asks?** | Does the diff match the acceptance criteria? Is anything promised but missing, or added that was not asked for? |
| **Tests** | Is new behavior covered, including the failure paths? Do the tests fail without the change? For a fix, is there a regression test? |
| **Security** | Does it touch keys, signing, spending limits, approvals, x402 or the escrow contract? Are inputs validated? Could a secret reach a log or an error message? Is there a way to bypass a limit or an approval? |
| **Docs** | Are the README, `docs/` and the OpenAPI file updated for any user-visible change? Do examples still run? |
| **Breaking changes** | Does a public type, config key, endpoint, CLI flag or event change? Is it noted in the CHANGELOG and, if needed, the upgrade guide? |
| **Scope and size** | Is it small enough to review? Unrelated refactors should be a separate PR. |
| **Maintainability** | Are names clear, errors typed, and dependencies justified? Does it follow the patterns around it? |

## Giving feedback

- Be specific and kind. Say what to change and why; link the docs or the code
  that shows the pattern.
- Mark how strongly you mean it: prefix with `nit:` for optional polish and
  `blocking:` for something that must change before merge. Unmarked comments
  are suggestions.
- Prefer a question to a command when you are unsure ("what happens when the
  quote is stale?").
- Review the change, not the person. Thank the author for finished work.
- If something is out of scope, say so and offer to track it in a new issue
  rather than growing the PR.

## Decisions

| Outcome | What to do |
|---|---|
| Approve | The change meets the checks above and CI is green. |
| Request changes | List what is blocking, and re-review within the response goal after the update. |
| Close | Only when out of scope, a duplicate, or abandoned, with a clear reason. Say how to reopen. |

Merge when approved, CI is green and, for owned paths, the owner has
approved. Squash-merge keeps the history readable; keep the `Closes #N` line
in the commit message so the issue closes.

## Code ownership

[`.github/CODEOWNERS`](../../.github/CODEOWNERS) lists an owner per area
(backend, x402, tools, policy, contracts, Python client, dashboard, docs, CI,
scripts). Today the same maintainer owns every area. To add a maintainer, list
their handle on the lines for the areas they review; the last matching pattern
in the file wins, so more specific paths go below general ones.
