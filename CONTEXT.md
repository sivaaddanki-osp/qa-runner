# qa-runner

AI-powered visual QA automation: tests are written as natural-language Markdown
(`.qa.md`), driven through a real browser, and judged by a mix of deterministic
checks and Claude.

## Language

**Parser**:
The local, regex-based converter from a `.qa.md` file to typed test steps.
_Avoid_: using "parser" for anything that calls an AI model

**Evaluator**:
The run-time judgment of an assertion against live page state (deterministic or AI).
_Avoid_: interpreter, checker

**Classifier**:
The parse-time categorizer that maps each assertion's wording to an assert class, disk-cached per file hash.

**Resolver**:
The executor of a deterministic check for a classified assertion inside the browser engine.

**Assert window**:
A run of consecutive non-WCAG assert steps that share one page state — deterministic checks run inline, the AI-bound remainder shares one snapshot and one Claude call.
_Avoid_: batch (the window subsumes the old batch path)

**Assert class**:
One of `text-present`, `text-absent`, `url-contains`, `element-state`, `count` (mechanical), or `semantic`, `visual` (AI-only).

**Deterministic verdict**:
The pass/fail outcome of a Resolver check; final on failure — the AI can never overturn it.

**Second opinion**:
The AI's independent judgment attached to a deterministic failure for human comparison; advisory only.

**Needs review**:
The report state of a step whose deterministic verdict and AI second opinion disagree; the step stays failed until a human settles it.

**Snapshot**:
The cached, enriched capture of page state (ARIA tree + curated element layer) used by the AI Evaluator.

**Step**:
One bullet line of a test (`Navigate`, `Click`, `Assert`, …) parsed into a typed action.

**Suite**:
One `.qa.md` file: frontmatter config plus its tests.

**Test folder**:
An optional `.qa/` directory that groups Suites; a project may contain many, each co-located with the code it exercises.

**Test discovery**:
The rule for what counts as a test — every `*.qa.md` file in the project tree, in any `.qa/` folder or loose, excluding vendor/build/output dirs and `_`-prefixed folders.

**Group**:
A Suite's organizational label, derived from its folder location relative to the project root; used to run or report a subset.
_Avoid_: route (which wrongly implies the URL under test)

**Organization**:
_Deferred (post-v1 — see [ADR-0005](docs/adr/0005-local-companion-ui-defer-saas.md))._
The tenancy unit of the cloud product; owns Projects and members. Every user gets a personal Organization at signup.

**Project**:
_Deferred (post-v1 — see [ADR-0005](docs/adr/0005-local-companion-ui-defer-saas.md))._
A registered application under test in the cloud; owns Test Files, Runs, and Project Tokens. Belongs to one Organization.
_Avoid_: using "project" for the local repo/workspace

**Companion UI**:
The local web app (the `web/` Next.js app, built `standalone`) launched by `qa-runner ui` in
a user's project. The primary way humans drive runs in v1; it spawns the CLI and reads its
stdout. The CLI is the headless entry point for CI/CD.

**Local Mode**:
Operation with no account: test files on disk are authoritative, results stay on the local
filesystem (`.qa-output/`). In v1 this is the **only** mode — whether runs are driven from the
CLI or the Companion UI.

**Cloud Mode**:
_Deferred (post-v1 — see [ADR-0005](docs/adr/0005-local-companion-ui-defer-saas.md))._
CLI operation against a linked Project: test files come from the cloud, execution stays local,
results are recorded in the cloud.

**Test File Version**:
_Deferred (post-v1 — see [ADR-0005](docs/adr/0005-local-companion-ui-defer-saas.md))._
An immutable snapshot of a Test File's content; every edit, push, recording, generation, or approved heal produces a new one.

**Heal Proposal**:
_Deferred (post-v1 — see [ADR-0005](docs/adr/0005-local-companion-ui-defer-saas.md))._
A self-healed step awaiting human review in Cloud Mode; approval turns it into a new Test File Version. In v1, heals rewrite the file on disk in place (Local Mode).

**Project Token**:
_Deferred (post-v1 — see [ADR-0005](docs/adr/0005-local-companion-ui-defer-saas.md))._
A revocable credential scoped to one Project, used by CI runners in place of a user login.

**Run**:
One CLI execution of a Project's tests (laptop or CI); in Cloud Mode it is recorded as the cloud's unit of history, watchable live.

**Provider**:
The pluggable AI backend that judges assertions and proposes heals — the AI counterpart of the browser engine abstraction.
_Avoid_: "model" for the abstraction (a Provider may expose several models)

**Secret**:
A sensitive value (password, token) referenced inside a Suite only via `${VAR}`, supplied from the environment — the gitignored `.qa/.env` file or the shell — and never written inline.
_Avoid_: putting a real secret literal in a `.qa.md`.

**Credential**:
The `auth:` config on a Suite describing how to authenticate to the site under test: a `loginUrl` plus `${VAR}` `username`/`password`, or an explicit `sessionFile`.

**Login**:
The scripted flow that authenticates using a Credential — navigate to `loginUrl`, fill the username/password fields, submit. It runs once as setup before a Suite's Tests.
_Avoid_: calling it a Step (Login is pre-suite setup, not a test Step).

**Session**:
The cached authenticated browser state (Playwright storageState) produced by a Login, reused across Runs and keyed by Credential identity (`loginUrl`+`username`); refreshed when it goes stale (a login form reappears).

## Relationships

- A **Suite** contains **Tests**; a **Test** contains ordered **Steps**
- The **Classifier** assigns each assert **Step** an **Assert class** (one Haiku call per **Suite** file, cached)
- The **Evaluator** resolves a mechanical class via a **Resolver** and everything else via Claude over a **Snapshot**
- A failed **Deterministic verdict** may carry a **Second opinion**; disagreement produces **Needs review**
- An **Organization** owns **Projects**; a **Project** owns **Test Files**, **Runs**, and **Project Tokens**
- A **Test File** holds one **Suite**; each edit or approved **Heal Proposal** creates a new **Test File Version**
- A **Run** executes the **Test File Versions** that were current when it started; its results link back to those exact versions
- In **Cloud Mode** a heal becomes a **Heal Proposal**; in **Local Mode** it rewrites the file directly
- A **Suite** may carry a **Credential** (`auth:`); before its **Tests** run, **Login** establishes a **Session** that is cached and reused across **Runs**. A **Secret** is referenced in a Suite only via `${VAR}` and resolved from the environment

## Example dialogue

> **Dev:** "The parser feels slow — every assert takes half a second."
> **Domain expert:** "That's not the **Parser** — parsing is local regex and takes milliseconds. You're seeing the **Evaluator**. Check whether those asserts got a mechanical **Assert class**; if the **Classifier** marked them `semantic`, they go to Claude."
> **Dev:** "And if a deterministic check fails but Claude thinks it passed?"
> **Domain expert:** "The **Deterministic verdict** stands. Claude's view is recorded as a **Second opinion** and the step is flagged **Needs review** for a human."

## Flagged ambiguities

- "parser" was used to mean both the `.qa.md` parser and the run-time assertion
  evaluation — resolved: **Parser** is parse-time only; run-time judgment is the
  **Evaluator** (2026-06-10).
- "local UI" vs "hosted UI" suggested two web apps — resolved: there is **one UI**,
  the hosted app; the CLI is the only local interface. What varies is the CLI's
  **Local Mode** / **Cloud Mode** (2026-06-12).
  **Reversed (2026-06-16, ADR-0005):** v1 ships the **Companion UI** — a *local* web app
  launched by `qa-runner ui`. There is no hosted app in v1; the cloud terms above are
  deferred. The UI is now the primary human interface; the CLI is the CI/CD interface.
- "the repo holds the test files" was ambiguous about *whose* repo — resolved: in
  **Cloud Mode** the canonical copy is in our database (see ADR-0004); a customer's
  git repo is only ever a source for `push` (2026-06-12).
- "route" was used for both a Suite's folder-derived label and the URL a test visits —
  resolved: the folder label is **Group**; the URL under test comes only from `base_url`
  + `Navigate` steps and is never inferred from disk layout (2026-06-16, ADR-0006).
- `auth:` frontmatter was documented as "automatic login" but never executed, and secrets
  were passed ad-hoc — resolved into the **Credential** / **Login** / **Session** model;
  secrets standardized on `${VAR}` + a gitignored `.qa/.env`; `cookieFile` replaced by
  `sessionFile` (Playwright storageState) (2026-06-18, ADR-0007).
