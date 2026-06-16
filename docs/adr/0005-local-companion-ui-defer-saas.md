# v1 ships a local companion UI; the hosted SaaS is deferred

Status: Accepted (2026-06-16). Supersedes ADR-0004.

qa-runner v1 ships as a **local companion UI**, not a hosted multi-tenant SaaS. A user
runs `npm install`, then `qa-runner ui` inside their project; a local web app (the existing
`web/` Next.js app, built in `standalone` mode and launched by the CLI) opens in their
browser and is the primary way they drive runs. The CLI remains the headless entry point for
CI/CD. AI calls use the user's own key (BYOK), read from `~/.qa-runner/config.json` or the
environment. There is **no account, no authentication, no organizations, no users/admin, no
server we host, and no database** — run history stays on disk in `.qa-output/`, exactly as in
local mode today.

We chose this over the hosted SaaS described in `docs/PRD.md` (Better Auth, organizations,
Neon + Drizzle, device-authorization login, project tokens, DB-canonical test files) because
the product owner wants the lowest-friction path to "a tool anyone can use": install, bring a
key, run. The multi-tenant concepts in the PRD — companies with an owner/admin and many
members — only have meaning against one shared backend, which a single-user local install
cannot provide. Rather than build auth and tenancy that a local tool cannot use, v1 drops them.

The CLI↔UI seam stays loosely coupled (the UI spawns the CLI as a subprocess and reads its
stdout), so a later hosted phase can point the same UI at a remote backend without a rewrite.

## Considered Options

- **Hosted multi-tenant SaaS** (the PRD; deferred): a true team system of record with shared
  history across machines and CI — but requires auth, tenancy, a database, and infrastructure
  we operate, which is the heavy build the owner wants to defer past v1.
- **Per-user local web UI with a local database** (rejected): e.g. SQLite + Prisma so each
  user "owns" their data locally. Rejected because run history already persists as JSON the UI
  reads, so a DB is not needed for v1; because a per-user local DB is not a team system of
  record anyway; and because Prisma's platform-specific engine binaries bloat an install we
  want to keep small.

## Consequences

- We give up, for v1, the team system of record / data-ownership value proposition. Nothing
  is shared across machines or CI runs; there is no cross-run history beyond a user's own disk.
- Browsers are **not** bundled: the package depends on `playwright-core` and fetches Chromium
  on first use (`qa-runner install-browsers`, or automatically at `qa-runner ui` startup),
  cached in the shared `~/.cache/ms-playwright`.
- The companion UI is shipped as a Next.js `standalone` build under `web-dist/` and launched
  by `qa-runner ui`, which sets `QA_RUNNER_PROJECT_DIR` (the user's cwd) and `QA_RUNNER_CLI`
  (the compiled CLI path) for the server.
- The recorder/preview/generate routes that spawn `tsx web/scripts/*.ts` or the `claude` CLI
  are not yet packaged for the standalone bundle; they work in local dev (`npm run web`). The
  primary run-and-view loop is the v1 deliverable.
- `docs/PRD.md` and `ADR-0004` describe the deferred hosted vision and no longer reflect v1.
  The version table's `source` column and the loose CLI↔UI seam keep the door open to revisit.
