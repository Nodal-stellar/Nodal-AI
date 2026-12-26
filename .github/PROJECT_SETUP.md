# Milestones and project board (maintainers)

Needs repo-admin access (issue #1106). Delete this file once done.

## Milestones

```bash
for m in "v1.1:Current sprint: core primitives, DX and test reliability" "v1.2:Next up: multi-party orchestration and advanced flows" "v2.0:Future: enterprise PayFi and cross-chain interoperability"; do
  gh api repos/Nodal-stellar/Nodal-AI/milestones -f title="${m%%:*}" -f description="${m#*:}"
done
```

Then assign open issues to a milestone, for example `gh issue edit <number> --milestone v1.1`.

## Project board

1. In the organization: **Projects → New project → Board**, named "Nodal AI Roadmap", visibility **Public**.
2. Make the Status field options: **Backlog**, **This sprint**, **In review**, **Done**.
3. In the project's **Workflows**, enable "Item added to project" (set to Backlog), "Pull request merged" (set to Done) and "Item closed" (set to Done). Turn on "Auto-add to project" for this repository.
4. Add the project's URL to the "Milestones and board" section of `ROADMAP.md` and to the README's Contributing list.
