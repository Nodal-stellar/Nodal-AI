#!/usr/bin/env bash
#
# starter_issues.sh — draft the weekly "Starter issues" Discussion post.
#
# Lists open, unassigned issues labelled both `good first issue` and
# `mentor-available`, and names each issue's mentor. A maintainer marks
# themselves as mentor by commenting `Mentor: @handle` on the issue; the most
# recent such comment wins. Issues without a mentor comment are skipped, so
# every issue in the post has someone to ask.
#
# Usage:
#   scripts/starter_issues.sh [max-issues]    # default 10
#
# Prints Markdown to stdout. Paste it into a new Announcements discussion and
# pin it (see "Mentored starter issues" in CONTRIBUTING.md).
#
# Needs the GitHub CLI (`gh`) logged in, and `jq`.

set -euo pipefail

REPO="${NODAL_REPO:-Nodal-stellar/Nodal-AI}"
MAX="${1:-10}"
WEEK="$(date -u +%G-W%V)"

issues_json="$(gh issue list --repo "$REPO" --state open \
  --label "good first issue" --label "mentor-available" \
  --search "no:assignee" --limit 50 \
  --json number,title,url,labels,comments)"

rows="$(jq -r --argjson max "$MAX" '
  map({
    number, title, url,
    complexity: ([.labels[].name | select(startswith("complexity: "))] | first // "complexity: ?"),
    mentor: ([.comments[].body | (capture("^mentor:\\s*@(?<h>[A-Za-z0-9-]+)"; "i") | .h)?] | last)
  })
  | map(select(.mentor != null))
  | sort_by(.number)
  | .[:$max][]
  | "| [#\(.number)](\(.url)) | \(.title | gsub("\\|"; "\\|")) | `\(.complexity)` | @\(.mentor) |"
' <<<"$issues_json")"

cat <<MD
# Starter issues — week ${WEEK}

New to Nodal AI? Each issue below is open, unclaimed and has a named mentor
who will answer questions and review your PR. Comment "I'll take this" on the
issue to claim it, then follow [Your first PR in 5 minutes](https://github.com/${REPO}/blob/main/CONTRIBUTING.md#your-first-pr-in-5-minutes).

| Issue | Title | Size | Mentor |
|---|---|---|---|
MD

if [[ -z "$rows" ]]; then
  echo "| — | No mentored starter issues this week | — | — |"
else
  printf '%s\n' "$rows"
fi

cat <<MD

One starter issue per person at a time, please, so there is enough to go round.
Stuck for more than a day? Mention your mentor on the issue.
MD
