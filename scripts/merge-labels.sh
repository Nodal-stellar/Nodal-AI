#!/usr/bin/env bash
# Merge duplicate GitHub labels (see docs/community/triage.md).
#
#   scripts/merge-labels.sh            dry run: print what would change
#   scripts/merge-labels.sh --apply    relabel issues/PRs and delete old labels
#
# Needs the GitHub CLI (`gh`) logged in with write access to the repository.
set -euo pipefail

REPO="${REPO:-Nodal-stellar/Nodal-AI}"
APPLY=0
[ "${1:-}" = "--apply" ] && APPLY=1

# "old-label:new-label" pairs. Keep in sync with docs/community/triage.md.
PAIRS=(
  "ci-cd:ci"
  "developer-experience:dx"
  "smart-contracts:contracts"
)

for pair in "${PAIRS[@]}"; do
  old="${pair%%:*}"
  new="${pair##*:}"
  echo "== $old -> $new"
  # --state all so closed and merged items are relabeled too.
  numbers=$(gh issue list -R "$REPO" --label "$old" --state all --limit 1000 --json number --jq '.[].number')
  prs=$(gh pr list -R "$REPO" --label "$old" --state all --limit 1000 --json number --jq '.[].number')
  for n in $numbers; do
    echo "issue #$n: add '$new', remove '$old'"
    [ "$APPLY" = 1 ] && gh issue edit "$n" -R "$REPO" --add-label "$new" --remove-label "$old"
  done
  for n in $prs; do
    echo "PR #$n: add '$new', remove '$old'"
    [ "$APPLY" = 1 ] && gh pr edit "$n" -R "$REPO" --add-label "$new" --remove-label "$old"
  done
  echo "delete label '$old'"
  [ "$APPLY" = 1 ] && gh label delete "$old" -R "$REPO" --yes
done

[ "$APPLY" = 1 ] || echo "Dry run only. Re-run with --apply to make these changes."
