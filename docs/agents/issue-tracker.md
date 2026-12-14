# Issue Tracker: GitHub Issues (Sole SSOT)

**GitHub Issues is the sole single source of truth (SSOT)** for specs, tickets, sub-issues, triage state, and blocking dependencies in this repository (`9GotStory/3doctor-dashboard`), managed through the `gh` CLI.

> **No `.scratch/` fallback:** Do **not** create, configure, or fall back to `.scratch/` local markdown files as an issue tracker. If `gh` authentication or network access is unavailable when an issue-tracker operation is required, stop and report the block to the user rather than creating a parallel local tracker.

## Target Repository Safety Rules

- **Verify before operating**: before ANY GitHub Issues or Labels operation (reading, listing, creating, editing, commenting, labeling, assigning, or closing), confirm the Target Repository with:

  ```bash
  gh repo view --json nameWithOwner
  git remote -v
  ```

  Expected Target Repository for this project: `9GotStory/3doctor-dashboard`. If the resolved repository does not match the user's intended Target Repository, stop and confirm with the user first.

- **Explicit repository targeting**: pass `--repo <owner>/<repo>` explicitly on every `gh` Issues or Labels command (for example `--repo 9GotStory/3doctor-dashboard`) and substitute `<owner>/<repo>` in every `gh api` path so fork or upstream defaults cannot misroute reads or writes.
- **Never write to upstream templates or skill repos**: never file issues or create labels in `9GotStory/react-gas-starter-template`, `9GotStory/fedora-handbook`, or `mattpocock/skills` unless that repository is the user's explicitly confirmed Target Repository.
- **No automatic remote creation during setup**: governance setup or bootstrap must never automatically create GitHub Issues or Labels on a remote repository.

## Conventions (GitHub)

- **Create an issue**: `gh issue create --repo <owner>/<repo> --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --repo <owner>/<repo> --json number,title,body,labels,state,comments`.
- **List issues**: `gh issue list --repo <owner>/<repo> --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create --repo <owner>/<repo> --parent <parent> ...`, or `gh issue edit <parent> --repo <owner>/<repo> --add-sub-issue <child>` afterwards (`gh` 2.94+). For older `gh`: `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (numeric database id). Also include `Part of #<parent>` at the top of the child body for human readability.
- **Blocking dependencies (native)**: use GitHub's **native issue dependencies** as the canonical, UI-visible representation:
  - Create with blocker: `gh issue create --repo <owner>/<repo> --blocked-by <n>,<n> ...`
  - Add blocker to existing issue: `gh issue edit <child> --repo <owner>/<repo> --add-blocked-by <blocker>` (`gh` 2.94+)
  - Older `gh` fallback: `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`, _not_ `#number` or `node_id`).
  - A ticket is unblocked only when every blocker is closed.
- **Count open blockers**:
  - `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by` (`0` means startable), or
  - `gh issue view <n> --repo <owner>/<repo> --json blockedBy --jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **Comment on an issue**: `gh issue comment <number> --repo <owner>/<repo> --body "..."`.
- **Apply / remove labels**: `gh issue edit <number> --repo <owner>/<repo> --add-label "..."` / `--remove-label "..."`.
- **Close**: post the explanation with `gh issue comment <number> --repo <owner>/<repo> --body "..."`, then `gh issue close <number> --repo <owner>/<repo>`. On an already-closed issue, `gh issue close --comment` drops the comment and still exits `0`.

## Pull Requests as a Triage Surface

**PRs as a request surface: no.** _(Set to `yes` only if this repository treats external PRs as feature requests; `/triage` reads this flag.)_

GitHub shares one number space across issues and PRs, so resolve an ambiguous bare `#N` with `gh pr view <N> --repo <owner>/<repo>` and fall back to `gh issue view <N> --repo <owner>/<repo>`.

## Skill Integration Rules

- **When a skill says "publish to the issue tracker"**: verify the Target Repository first, then create or update the GitHub Issue with explicit `--repo <owner>/<repo>` (using `--parent` and `--blocked-by` for sub-tickets). Never fall back to `.scratch/`.
- **When a skill says "fetch the relevant ticket"**: verify the Target Repository and read the GitHub Issue via `gh issue view <number> --repo <owner>/<repo> --json number,title,body,labels,state,comments`.
- **One Issue per Session**: execute one unblocked ticket per session; check open blockers before claiming or starting work.

## Wayfinding Operations (GitHub Only)

When using `/wayfinder` (optional skill), operate strictly on GitHub Issues with verified Target Repository and explicit `--repo <owner>/<repo>`:

- **Map**: a single issue labelled `wayfinder:map` holding Notes / Decisions-so-far / Fog.
- **Child ticket**: linked as a GitHub sub-issue (`--parent <map>`) with label `wayfinder:<type>` (`research` / `prototype` / `grilling` / `task`) and native `--blocked-by` dependencies.
- **Frontier query**: list open sub-issues of the map, excluding any with open blockers or an assignee; first in map order wins.
- **Claim**: `gh issue edit <n> --repo <owner>/<repo> --add-assignee @me`.
- **Resolve**: comment the finding, close the child issue, and append a context pointer to the map's Decisions-so-far.
