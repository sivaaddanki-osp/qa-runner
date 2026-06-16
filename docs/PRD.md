# PRD: qa-runner Cloud — SaaS v1

> **Superseded for v1 by [ADR-0005](adr/0005-local-companion-ui-defer-saas.md) (2026-06-16).**
> v1 now ships a **local companion UI** (`qa-runner ui`) with BYOK and no cloud/auth/database.
> This document describes the **deferred hosted vision** and is retained as the reference for a
> possible later hosted phase, not as the current implementation target.

Status: Superseded for v1 (was: Approved for implementation 2026-06-12)
Owner: Siva Addanki

## 1. Problem & vision

qa-runner is an AI-powered visual QA tool: natural-language `.qa.md` tests driven through a
real browser, judged by deterministic checks plus Claude. Today it is entirely local — results
land in `.qa-output/`, history dies with the workspace, and nothing is shared across a team or
across CI runs.

The vision: **a cloud system of record for QA runs**. Users `npm install qa-runner`, log in
once via the browser, and every run — from a laptop or a CI runner — lands in a hosted
dashboard with full history, live progress, screenshots, anomaly explanations, and reviewable
self-heal proposals. The CLI stays the execution engine; the hosted UI is where tests are
edited, runs are watched, and heals are approved.

End goal (post-v1): hosted runners that execute tests on our infrastructure, making the
hosted UI a full run-and-review environment.

## 2. Personas & core flows

**Developer (laptop)**
1. `npm install -g qa-runner`
2. `qa-runner login` → prints a URL + code, opens the hosted UI in a browser → authenticates
   (device authorization flow) → CLI receives a token
3. `qa-runner link` → picks/creates a Project; writes `qa-runner.json` into the repo
4. `qa-runner push` → imports existing local `.qa.md` files into the Project
5. `qa-runner run` → pulls current test files from the cloud, executes locally (browser + AI
   calls on the laptop, BYOK), streams progress up
6. Watches the run live in the hosted UI; reviews results, anomalies, a11y issues

**CI runner (headless)**
1. `QA_RUNNER_TOKEN` (project-scoped token, created in the UI) set as a CI secret
2. `qa-runner run --headless` → authenticates with the token, pulls test files, runs,
   streams results
3. Exit code gates the pipeline; the run appears in the hosted UI attributed to CI

**Reviewer (browser only)**
- Browses run history and trends per Project
- Reviews **heal proposals**: when self-healing fires during a run, the healed step arrives as
  a pending proposal with a diff; approving it creates a new test file version
- Edits test files directly in the hosted UI editor (DB-canonical, versioned)

## 3. V1 scope — decisions

| # | Decision |
|---|----------|
| 1 | **BYOK**: customers supply `ANTHROPIC_API_KEY`; AI calls go direct CLI→Anthropic. The backend never proxies AI calls and never receives screenshots for AI purposes. |
| 2 | **Local execution**: browsers and AI calls run on the user's machine or CI runner. Hosted runners are a later phase. |
| 3 | **Stack**: the existing `web/` Next.js 15 app becomes the hosted SaaS. Neon Postgres + Drizzle ORM; Cloudflare R2 (presigned uploads) for screenshots; deployed on Vercel. |
| 4 | **Auth**: Better Auth in our Postgres, with the device-authorization (CLI login), api-key (project tokens), and organization plugins. |
| 5 | **CI auth**: project-scoped tokens (`QA_RUNNER_TOKEN`), upload+pull permissions, revocable in the UI. |
| 6 | **Test files are DB-canonical in cloud mode** (ADR-0004): the hosted UI is the editor; files are versioned; self-heals become proposals pending approval instead of local rewrites. |
| 7 | **CLI keeps both modes**: local mode is today's behavior byte-for-byte (no account, local files, `.qa-output/`); cloud mode activates when a token and a linked project are present. |
| 8 | **Organizations from day one**: every Project belongs to an Organization; a personal org is auto-created at signup so solo users see no friction. |
| 9 | **One UI**: the hosted app. V1 has no Run button — runs start from the CLI/CI and stream live into the UI. |
| 10 | **No billing, no limits in v1**: pure open beta. |

### Non-goals (v1)

- Hosted runners (no browser execution on our infrastructure)
- Billing, plans, quotas, usage metering
- Triggering or recording runs from the browser (`/recorder`, `/inspector`, and the
  local-execution API routes are gated behind `QA_RUNNER_LOCAL_MODE=1`; never enabled on the
  hosted deploy)
- Proxying AI calls or storing customer AI keys
- GitHub OIDC for CI (project tokens only)
- AI providers beyond Anthropic (the provider seam lands in v1; additional providers later)

### Accepted risks

- **Unmetered storage**: with no limits, a runaway CI loop can fill blob storage. Accepted
  for beta speed; usage counters can be added later (beta-period usage will not be
  backfilled).
- **Cloud-mode CI depends on backend availability** (file pull). Mitigated by local mode and
  by caching pulled files in `.qa-cache/cloud/`.

## 4. Domain model

| Entity | Meaning |
|---|---|
| **Organization** | Tenancy unit. Owns Projects and members. Personal org auto-created at signup. |
| **Project** | A registered application under test. Owns test files, runs, and tokens. Linked to a repo directory via `qa-runner.json`. |
| **Test File** | A `.qa.md` file, DB-canonical in cloud mode, identified by normalized path within a Project. |
| **Test File Version** | Immutable content snapshot of a Test File. Source: `push`, `editor`, `record`, `generate`, or `heal`. |
| **Heal Proposal** | A self-healed step awaiting human review; approval creates a new Test File Version. |
| **Run** | One CLI execution recorded in the cloud: status, engine, trigger (cli/ci), totals, stats. |
| **Test Result / Step Result** | Per-test and per-step outcomes within a Run, linked to the exact Test File Version that ran. |
| **Screenshot** | Blob in R2, referenced by Step Results; bytes never touch Postgres. |
| **Project Token** | Revocable CI credential scoped to one Project (upload + pull). |

Note: **Suite** remains a file-level concept (one `.qa.md` = one suite); `suite_name` is
denormalized onto test results rather than modeled as a table.

## 5. Technical architecture

### 5.1 Repo layout (npm workspaces)

```
qa-runner/                  # root = published npm package `qa-runner` (paths unchanged)
  package.json              # adds "workspaces": ["shared", "web"]
  src/...                   # CLI source, as today
  shared/                   # @qa-runner/wire — published; types + type guards only, zero runtime deps
    src/events.ts           # RunEvent union (wire protocol), heal proposal DTOs
    src/api.ts              # request/response DTOs + type guards
  web/                      # Next.js app → Vercel (Root Directory = web/)
```

`@qa-runner/wire` is shared by both sides. The web app must **not** depend on the root
package — that would drag Playwright into the Vercel build.

### 5.2 Database (Drizzle, Neon Postgres)

Better Auth generates: `user`, `session`, `account`, `verification`, `organization`,
`member`, `invitation`, `apikey`, `deviceCode`. Personal org creation hooks
`databaseHooks.user.create.after`.

Our tables:

| Table | Key columns |
|---|---|
| `projects` | `id`, `org_id`, `name`, `slug` (unique per org), `default_base_url` |
| `project_tokens` | `id`, `project_id`, `apikey_id` (Better Auth), `name`, `scopes ('upload','pull')`, `revoked_at` — wraps the user-owned apikey with project scoping |
| `test_files` | `id`, `project_id`, `path` (forward-slash normalized, unique per project), `current_version_id`, `deleted_at` |
| `test_file_versions` | `id`, `test_file_id`, `version`, `content`, `content_sha256`, `source (push\|editor\|record\|generate\|heal)`, `author_user_id?`, `parent_version_id?` |
| `heal_proposals` | `id`, `test_file_id`, `base_version_id`, `run_id?`, `original_step`, `healed_step`, `explanation`, `status (pending\|approved\|rejected\|superseded)`, `created_version_id?` |
| `runs` | `id` (client-generated UUID = idempotency key), `project_id`, `status (running\|passed\|failed\|error\|expired)`, `engine`, `trigger (cli\|ci)`, `cli_version`, `actor_user_id?`, `token_id?`, timestamps, totals, `devices jsonb`, `stats jsonb` |
| `test_results` | `id`, `run_id`, `test_file_id?`, `file_version_id?`, `suite_name`, `test_name`, `device_name`, `status`, `duration_ms`, `anomalies jsonb`, `a11y_issues jsonb` |
| `step_results` | `id`, `test_result_id`, `idx`, `raw`, `type`, `status`, `error?`, `duration_ms`, `resolved_by?`, `assert_class?`, `needs_review`, `healed`, `claude_explanation?`, `second_opinion?`, `phases jsonb`, `screenshot_id?` |
| `screenshots` | `id`, `run_id`, `name`, `r2_key`, `content_type`, `byte_size?`, `sha256?`, `uploaded` |
| `run_events` | `id`, `run_id`, `seq` (unique per run), `type`, `payload jsonb` — append-only ingest log; powers the live viewer |

**JSONB rule**: anything the UI filters/sorts/joins on becomes a column; display-only data
stays JSONB. `screenshotBase64` and `ariaSnapshot` are **never** sent to the backend (BYOK
privacy boundary + Vercel request-size cap).

### 5.3 Ingest API (`web/src/app/api/v1/`)

Auth: browser = Better Auth session cookie; CLI = `Authorization: Bearer` with a device-flow
user token or project token.

| Route | Auth | Purpose |
|---|---|---|
| `GET /v1/me` | bearer | whoami / token validation |
| `GET/POST /v1/orgs/:org/projects` | user | list/create for `qa-runner link` |
| `GET /v1/projects/:id/files` | pull | manifest `{path, fileId, version, sha256}[]` |
| `GET /v1/projects/:id/files/:fileId` | pull | current (or pinned) version content |
| `POST /v1/projects/:id/files` | upload | push: upsert by path; no-op when sha256 matches |
| `POST /v1/runs` | upload | create run; upsert on client `runId` (CI retry-safe) |
| `POST /v1/runs/:id/events` | upload | batched events `{seq, type, payload}[]`; `ON CONFLICT (run_id, seq) DO NOTHING` |
| `POST /v1/runs/:id/screenshots` | upload | `{name, contentType, sha256}` → `{screenshotId, uploadUrl}` (R2 presigned PUT) |
| `POST /v1/runs/:id/finalize` | upload | full report summary; **canonical** — reconciles whatever streaming produced; idempotent |
| `POST /v1/runs/:id/heal-proposals` | upload | cloud-mode SelfHealer output |

**Transport: batched HTTP POST, not websockets.** Vercel serverless has no websockets, and
SSE upstream from CI proxies is fragile. The CLI buffers events and flushes every ~2s or 25
events with retry + exponential backoff; `seq` makes retries idempotent; `finalize` is the
source of truth, so a dropped batch degrades liveness, never correctness. A Vercel cron marks
`running` runs with no events for 15 minutes as `expired`.

Live viewer: poll `GET /v1/runs/:id/events?since=<seq>` every ~2s (session auth). SSE fan-out
can be added later without protocol change.

### 5.4 CLI changes

New commands: `login` (device flow: request code → open browser → poll for token), `logout`,
`whoami`, `link [project]` (writes `qa-runner.json` `{projectId, apiUrl}` — committed),
`push [input]`, `pull`.

- Token storage: `~/.qa-runner/config.json` (`os.homedir()` — works on win32). Precedence:
  `QA_RUNNER_TOKEN` env > config file.
- **Cloud mode is active iff a token is present AND `qa-runner.json` is found** (walking up
  from cwd). Otherwise behavior is exactly today's local mode.
- Cloud pull-on-run: download current file versions to `.qa-cache/cloud/<projectId>/`, feed
  the existing `resolveInput`, keep a `path → {fileId, versionId}` manifest in memory so
  results and heal proposals link to exact versions.
- Local outputs (`.qa-output/`, reports) still produced in cloud mode — cloud is additive.

**Seams (Phase 0 refactors, no behavior change):**

- `RunSink` (`src/orchestrator/run-sink.ts`): optional constructor param on `ClaudeRunner`
  (alongside the existing optional stats sink); called at the points that already write step
  progress to stdout. `CloudRunSink` (`src/cloud/run-sink.ts`) assigns `seq`, batches events,
  requests presigned URLs, uploads screenshot files from disk, calls finalize.
- `HealTarget` strategy extracted from the single `rewriteStepInFile` call site in
  `src/orchestrator/self-healer.ts`: `LocalFileHealTarget` (today's rewrite) vs
  `CloudHealTarget` (POST heal proposal, no local rewrite).
- `IAiProvider` (`src/providers/interface.ts`) extracted from `anthropic-client.ts` /
  `claude-code-client.ts`, mirroring `IBrowserEngine`; `callClaudeApi` stays as a thin
  delegate so call sites don't change.

### 5.5 Web app changes

Added: Better Auth wiring (`web/src/lib/auth.ts`, `/api/auth/[...all]`, `/login`,
middleware), Drizzle (`web/src/lib/db/`), R2 presigning (`web/src/lib/r2.ts`), org/project
switcher in `NavRail`, routes `/[org]/[project]/files` (editor + version history + diff),
`/runs` (list), `/runs/[runId]` (live + final viewer reusing `RunPage` components via a
`useRunEvents` polling hook), heal review queue (extends `SelfHealDiff`), token management
under settings. Screenshot serving resolves IDs to R2 presigned GET redirects.

Gated behind `QA_RUNNER_LOCAL_MODE=1` (404 otherwise; never set on Vercel): `/recorder`,
`/inspector`, and the local-execution routes `/api/run/*`, `/api/recorder/*`,
`/api/preview/*`, `/api/generate`, `/api/heal`, `/api/files`, `/api/settings`. The local
`npm run web` dev experience survives unchanged.

## 6. Phasing (each phase shippable)

| Phase | Contents | Done when |
|---|---|---|
| **0 — Seams** | npm workspaces, `@qa-runner/wire`, `IAiProvider`, `RunSink`, `HealTarget` (pure refactor) | `npm run check` green; CLI behavior unchanged |
| **1 — Tracer bullet** | Better Auth + personal org + projects + device flow; `login`/`link`/`push`; runs create + finalize; minimal hosted runs list/detail | **login → link → push → run → results visible in hosted UI** |
| **2 — Screenshots** | R2 presigned uploads in `CloudRunSink`; viewer parity (anomalies, a11y, needs-review) | screenshots render in hosted run detail |
| **3 — Live runs** | `run_events` ingest + polling live viewer + expiry cron | an in-flight CI run is watchable in the UI |
| **4 — DB-canonical files** | editor + versioning + diff; pull-on-run; cloud `record`/`generate`; heal proposal queue; ADR-0004 in force | a heal fired in CI is approved in the UI and becomes a new version |
| **5 — Beta hardening** | project tokens UI + CI docs; org invitations; npm publish of `qa-runner` + `@qa-runner/wire` | external beta users onboard unassisted |

Later phases (explicitly out of v1): hosted runners (Run button appears in UI), billing +
limits, additional AI providers, GitHub OIDC for CI.

## 7. Risks & open questions

1. **Better Auth device-authorization plugin maturity** — newest of the three plugins; verify
   poll/expiry semantics first in Phase 1. Fallback: `qa-runner login --token` with a key
   generated in the UI.
2. **api-key plugin is user-owned** — project tokens need the `project_tokens` wrapper;
   confirm server-side verification works without a user session.
3. **Vercel limits** — ~4.5MB request bodies (screenshots must never ride in events) and
   function duration caps (polling, not SSE, for the live viewer).
4. **Neon in serverless** — use the Neon HTTP driver per request; batch event inserts.
5. **`claude-runner.ts` is 1121 LOC** — the sink must stay additive; do not restructure it in
   this project.
6. **Path normalization** — `test_files.path` is forward-slash normalized (CLI runs on
   Windows; precedent exists in `src/runner.ts`).
7. **`web/src/lib/stdout-parser.ts`** is replaced by the typed wire protocol for cloud; it
   survives only for the gated local mode.
