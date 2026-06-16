# Test files are DB-canonical in cloud mode — the hosted UI is the editor

> **Superseded by [ADR-0005](0005-local-companion-ui-defer-saas.md) (2026-06-16).** v1 ships a
> local companion UI with no cloud, no database, and no DB-canonical files. This ADR describes
> the deferred hosted vision and does not apply to v1.

In cloud mode, the master copy of every `.qa.md` file lives in our database, versioned, and
the hosted UI is where it is edited. The CLI pulls the current versions before a run
(`.qa-cache/cloud/<projectId>/`) and feeds them to the existing parser; `qa-runner push`
imports local files as new versions; `record` and `generate` write versions to the DB instead
of disk. Self-healing no longer rewrites a file in place: in cloud mode a heal becomes a
**heal proposal** — a pending diff reviewed and approved in the UI, where approval creates
the next file version. We chose this over the industry-conventional git-canonical model
(tests live in the customer's repo, the cloud stores read-only per-run snapshots) because the
product's owner wants the hosted UI to be a true test editor — usable by people who never
touch the repo — and because reviewable heals fit naturally on top of DB versioning, which is
what the existing `--heal-confirm` flag was reaching for.

Local mode is unaffected: files on disk remain authoritative and heals rewrite them in place,
exactly as before.

## Considered Options

- **Git-canonical with per-run snapshots** (rejected): no sync problem, CI needs no backend
  to fetch files, and test changes ride in PRs next to the code they test — but the hosted UI
  is then only a viewer, and browser-based editing (the desired product) would require a git
  integration to be more than cosmetic.
- **Two-way sync between repo and DB** (rejected): edit anywhere, sync everywhere — in
  practice merge conflicts, last-write-wins data loss, and the hardest engineering on the
  roadmap for marginal v1 value.

## Consequences

- A cloud-mode CI run depends on our backend being reachable at file-pull time. Mitigations:
  local mode always works offline, and pulled versions are cached on disk.
- Test changes no longer appear in customers' pull requests; a test edit cannot be reviewed
  alongside the app change it accompanies. Teams that need that coupling must use local mode.
- Every run links results to the exact `test_file_versions` row that executed, so history,
  diffs between runs, and heal review come for free from the versioning scheme.
- A future "edit in UI → open PR in the customer's repo" integration would reverse part of
  this decision; the version table's `source` column keeps that door open.
