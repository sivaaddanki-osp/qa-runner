# qa-runner — Agent Guide

> This document is the canonical, machine-readable guide for writing and running
> `qa-runner` tests. It is served verbatim by the bundled **qa-runner MCP server**
> (`qa-runner mcp`) so that a coding agent installed in a consuming repo can author
> `.qa.md` tests correctly and drive the tool without guessing. If the MCP server is
> unavailable, this same content is mirrored in the project `README.md` (the fallback).

## What qa-runner is

qa-runner is an AI-powered visual QA automation tool. You write tests in plain Markdown
(`.qa.md` files), and qa-runner drives a real browser (Playwright Chromium or Claude
Chrome) to execute them. Assertions are resolved **deterministically** in the browser
when possible (fast, free, stable) and routed to Claude only when they are genuinely
semantic or visual. It produces an HTML/JSON/Markdown report with screenshots and
plain-English explanations of any failure.

The agent's job in a consuming repo is usually one of:

1. **Author tests** — turn a feature/page/flow into a `.qa.md` file.
2. **Run tests** — invoke the CLI (or the MCP `run_qa_tests` tool) and read the report.
3. **Fix failing tests** — read the failure explanation, adjust steps, re-run.

---

## Where tests live

A test is **any `*.qa.md` file in the project** — qa-runner discovers them by walking the
whole tree. There is no single mandatory location:

- Group them in a **`.qa/` folder**, and use **as many as you like**, co-located with the
  code they test: `src/checkout/.qa/cart.qa.md`, `src/auth/.qa/login.qa.md`.
- Or keep a **root `.qa/`** folder, optionally with feature subfolders: `.qa/checkout/…`.
- Or drop a **loose `.qa.md`** anywhere. All three are equally valid.

Discovery skips `node_modules`, `.git`, build/output dirs (`dist`, `web-dist`, `.next`,
`build`, `coverage`, `.qa-output`), other dot-directories, and `_`-prefixed folders (use
`_shared/` for snippets you don't want run on their own).

Each test gets a **group** — its folder location relative to the project root, with any
`.qa` segment stripped (`src/checkout/.qa/cart.qa.md` → group `src/checkout`). The group is
purely organizational (for `--group` selection and report sectioning) — it is **not** a URL.
The URL a test visits comes only from `base_url` + `Navigate` steps.

`qa-runner run` with no argument runs everything; `qa-runner run src/checkout` runs just that
subtree; `qa-runner run path/to/file.qa.md` runs one file.

---

## The `.qa.md` file format

A test file has optional YAML **frontmatter** (suite-level config) followed by one or more
**`## Test:` blocks**, each with optional per-test metadata and a list of step bullets.

```markdown
---
suite: Checkout Flow
base_url: https://shop.example.com
tags: [smoke, checkout]
auth:
  username: ${QA_USER}
  password: ${QA_PASS}
  loginUrl: /login
---

## Test: Add to cart
priority: high
tags: [smoke]

- Navigate to /products/widget
- Assert: "Add to cart" button is visible
- Click: Add to cart
- Assert: cart count shows "1"
- Screenshot: cart-updated
```

### Suite frontmatter keys

| Key           | Type                                | Meaning |
|---------------|-------------------------------------|---------|
| `suite`       | string                              | Display name. Defaults to the filename. |
| `base_url`    | string                              | Prepended to relative `Navigate to` targets. |
| `tags`        | string[]                            | Suite-wide tags (used by `--tag` filtering). |
| `devices`     | string[]                            | Suite-wide device groups. |
| `network`     | `fast` \| `slow-3g` \| `offline`    | Throttling profile. |
| `description` | string                              | Free text; given to the AI evaluator as context. |
| `auth`        | object                              | See auth fields below. |

`auth` enables automatic login before the suite runs. qa-runner navigates to `loginUrl`,
detects the login form, fills the username and password fields, submits, then waits for the app
to reach an authenticated state before running any tests. It handles **single-form** and
**email-first / two-step** flows (fill email → Continue → fill password). The authenticated
session (cookies + localStorage) is cached and reused across runs (keyed by `loginUrl`+`username`),
so login normally happens **once per credential per run** — every suite sharing that credential
reuses the cached session. Always use `${VAR}` for `username`/`password` (see **Credentials &
secrets**) — never inline them.

Login is **fully deterministic** — no AI, no screenshots. Field detection uses an ordered
selector cascade (`autocomplete` attributes → input types → name/id/placeholder/aria → labels),
so it works on most apps with zero tuning. Forms it can't drive (SSO, OTP, captchas) use
`sessionFile` or the `qa-runner login` capture command (below).

**`auth` fields:**

| Field             | Required | Meaning |
|-------------------|----------|---------|
| `accessToken`     | — | **Fastest path.** A Bearer token / JWT to inject directly — skips UI login entirely. Supports `${VAR}`. |
| `tokenKey`        | — | localStorage key and cookie name used when injecting `accessToken`. Default: `'authToken'`. |
| `tokenDomain`     | — | Domain for cookie injection when using `accessToken` (e.g. `app.example.com`). Omit if the app only reads from localStorage / headers. |
| `loginUrl`        | recommended | URL of the login page. Relative paths resolve against `base_url`. |
| `username`        | if using scripted login | Use `${VAR}` — never inline. |
| `password`        | if using scripted login | Use `${VAR}` — never inline. |
| `sessionFile`     | — | Path to a pre-captured Playwright storageState file. Skips scripted login entirely. Use for SSO, OTP, and multi-step flows the heuristics can't drive. |
| `validationUrl`   | optional | A URL that is only reachable when logged in (e.g. `/dashboard`). When using `accessToken`, qa-runner navigates here after injection to confirm the token was accepted. For scripted login, used to validate a cached session before attempting UI login. **Auto-learned:** after the first successful login qa-runner records the landing URL and uses it as the validationUrl automatically, so you rarely need to set this by hand. An explicit value always wins. |
| `successSelector` | for SPAs | A CSS selector for an element that only appears when authenticated (e.g. `"[data-testid='user-avatar']"`). Used to detect login completion in apps where the URL does not change after submit. |

**Three auth paths — fastest to slowest:**

```yaml
# Path 1: Token injection (no UI, no session cache — fastest)
auth:
  accessToken: ${QA_ACCESS_TOKEN}
  tokenKey: authToken                             # optional, default 'authToken'
  tokenDomain: app.example.com                   # optional, for cookie injection
  validationUrl: /dashboard                      # recommended: confirms token worked

# Path 2: Cached session / storageState file (no UI on cache hit)
auth:
  sessionFile: .qa/sessions/admin.json           # pre-recorded Playwright storageState

# Path 3: Scripted UI login (heuristic — slowest, but zero setup)
auth:
  loginUrl: /login
  username: ${QA_USER}
  password: ${QA_PASS}
  validationUrl: /dashboard                      # skip re-login if cached session works
  successSelector: "[data-testid='user-avatar']" # SPA: wait for this post-submit
```

**Token injection** (when `accessToken` is set) injects into three layers simultaneously:
- `localStorage[tokenKey]` on the app's origin
- `Authorization: Bearer <token>` header on every request
- A cookie (name=`tokenKey`, domain=`tokenDomain`) — only when `tokenDomain` is set

**Scripted login completion** is detected by racing several signals concurrently (25 s budget,
but it usually resolves in seconds) — whichever fires first unblocks the run:
- **URL departure** from `loginUrl` (redirect-based auth).
- **`successSelector`** becoming visible (SPAs that auth in-place — set this to speed them up).
- **Login form gone** with the page settled.
- **Cookie / localStorage mutation** vs a pre-submit snapshot (XHR-based auth).

The verdict is then validated (form gone or URL departed, and no visible error message on the
login page). **If login fails**, the suite is skipped and the HTML report shows exactly why:
the final URL, page title, the on-page error text, which signals timed out, and a screenshot.

**Manual capture — `qa-runner login`** — for any app the scripted login can't drive (SSO, OTP,
unusual forms), log in by hand once and reuse the session:

```bash
# Key the saved session to a suite's auth: block — the next run reuses it, no scripted login:
qa-runner login --suite src/checkout/.qa/cart.qa.md

# Or capture to an explicit storageState file to reference via auth.sessionFile:
qa-runner login https://app.example.com/login --output .qa/sessions/admin.json
```

It opens a headed browser; log in, then close the window — the session is saved where the runner
looks for it (and the landing URL is learned automatically). Sessions live in the gitignored
`.qa-output/sessions/`; delete that folder to force a fresh login.

**Recorded logins become `auth:` automatically.** When `qa-runner record` captures a login
sequence, it emits an `auth:` block (with `${VAR}` placeholders) instead of raw fill/click
steps, and writes the real secrets to the gitignored `.qa/.env` — never into the `.qa.md`. If a
suite still logs in via raw steps without an `auth:` block, the parser warns you to convert it
(raw-step logins re-login in every fresh browser context; `auth:` caches and shares the session).

### Per-test metadata (lines between `## Test:` and the first step)

| Key          | Type                                          | Meaning |
|--------------|-----------------------------------------------|---------|
| `priority`   | `low` \| `medium` \| `high` \| `critical`     | Defaults to `medium`. |
| `tags`       | string[]                                       | e.g. `[smoke, a11y]`. |
| `devices`    | string[]                                       | Restrict this test to device groups (`mobile`, `tablet`, `desktop`). |
| `depends_on` | string                                         | Name of another test that must **pass** first; otherwise this test is skipped. |
| `sla`        | string                                         | Free-text SLA note. |
| `network`    | `fast` \| `slow-3g` \| `offline`               | Per-test network override. |

> Metadata lines must appear **before** the first `- ` step. A metadata-looking line
> after steps begin is treated as a mistake and warned about.

---

## Step grammar (verbs)

Each step is a Markdown bullet (`- `). The leading verb is matched case-insensitively.
Both the `Verb: target` and `Verb target` forms work where shown.

| Verb                          | Forms                                                              | Notes |
|-------------------------------|-------------------------------------------------------------------|-------|
| **Navigate**                  | `Navigate to /path` · `Navigate to https://...`                   | Relative paths resolve against `base_url`. |
| **Click**                     | `Click: Add to cart` · `Click Add to cart`                        | Target is a natural-language element description. |
| **Double-click** / **Right-click** | `Double-click: row 3` · `Right-click: row 3`                 | Compound click variants. |
| **Fill** / **Type** / **Enter** | `Fill email with: a@b.com` · `Type email: a@b.com`              | `<target> with: <value>` or `<target>: <value>`. |
| **Clear**                     | `Clear: Search`                                                   | Empties an input. |
| **Check** / **Uncheck**       | `Check: "Remember me"` · `Uncheck: Subscribe`                     | Checkbox/radio actions (**not** assertions — see migration note). |
| **Assert** / **Verify**       | `Assert: page title contains "X"`                                 | The condition to verify. See **Assertions** below. |
| **Upload**                    | `Upload: avatar.png to "Photo"` · `Upload: file.png`              | `<file> to <target>`; file paths are relative to the run cwd. |
| **Screenshot**                | `Screenshot: cart-updated`                                        | Names the captured image in the report. |
| **Wait**                      | `Wait: 2s` · `Wait for results to load`                           | A duration or a natural-language condition. |
| **Hover**                     | `Hover: profile menu` · `Hover profile menu`                      | |
| **Scroll**                    | `Scroll: footer` · `Scroll to bottom` · `Scroll footer`           | |
| **Select**                    | `Select: Large from size dropdown`                                | `<value> from <target>`. |
| **Press**                     | `Press: Enter` · `Press Enter`                                    | A keyboard key. |
| **Focus** / **Blur**          | `Focus: Email` · `Blur`                                           | |
| **Reload** / **Back** / **Forward** | `Reload` · `Go back` · `Forward`                            | Browser history/navigation; take no target. |
| **Resize**                    | `Resize to 1280x800`                                              | Sets the viewport (persists for later steps). |
| **Accept dialog** / **Dismiss dialog** | `Accept dialog` · `Dismiss dialog`                      | Arms a one-shot native-dialog handler for the **next** step's action. Prefer the `[dialog=…]` modifier (below). |

Unrecognised verbs are parsed as a no-op and produce a parser warning — always start a
step with one of the verbs above.

> **Migration:** `Check` is now a **checkbox action**, no longer an alias for `Assert`. Rewrite
> any `Check: <condition>` assertions as `Assert:` or `Verify:`.

### Step modifiers

Append a `[key=value, flag, …]` suffix to fine-tune a step. The suffix is stripped before the
assertion classifier runs, so adding `[soft]` to an assert does not change how it is classified.

| Modifier        | Meaning |
|-----------------|---------|
| `timeout=10s` / `timeout=500ms` | Override this step's wait/timeout. |
| `nth=2`         | Pick the 2nd match (rarely needed — prefer `within`). |
| `within=header` | Scope element resolution to a container. Landmark-aware: `header`/`nav`/`main`/`footer`/`sidebar`/`dialog`, or an `aria-label` / test-id / labelled region / CSS selector. |
| `soft`          | Assertion failure marks the test failed but **continues** (collect several failures). |
| `optional`      | Step failure is **not** counted against the test (best-effort). |
| `dialog=accept` / `dialog=dismiss` / `dialog=accept:"text"` | Handle the native dialog the step provokes (handler armed just before the action). |
| `tab=2`         | Run this step against the 2nd browser tab. |
| `frame="checkout"` | Run this step inside the named iframe. |

```markdown
- Click: Add to cart [nth=2, within=main]
- Assert: banner shows "Saved" [soft]
- Click: Dismiss [optional]
- Click: Delete [dialog=accept]
- Fill: Card number with 4111... [frame="checkout"]
```

A misspelled or unknown modifier inside a recognized `[...]` is a hard parse error (so a typo
never silently does nothing). A trailing `[...]` that isn't a modifier list — e.g. a CSS target
like `Click: [data-testid="x"]` — is left attached to the target.

### Includes (reusable snippets)

Factor a repeated sequence (login, cookie-accept, seed) into a `_shared/` snippet and pull it in:

```markdown
## Test: Checkout
- Include: login        # inlines _shared/login.qa.md's steps here
- Navigate to /cart
```

`Include: <name>` resolves `<name>.qa.md` from the nearest `_shared/` folder walking up the
tree, then a root `.qa/_shared`. Snippets may include other snippets; cycles and excessive
nesting fail loudly at parse time. There are no parameters — vary behaviour with `${VAR}`.

### Setup / Teardown

`## Setup` and `## Teardown` blocks run before / after **each** test in the file (and may
`Include:`):

```markdown
## Setup
- Include: login

## Test: Buy a widget
- Navigate to /products/widget
- Click: Add to cart

## Teardown
- Click: Logout
```

Setup failure fails the test and skips its body; **teardown always runs** (best-effort — its
failures are reported but never flip the verdict). Suite-level `auth:` login still runs once
before the whole suite; setup runs per test.

---

## Assertions: deterministic vs AI

Before a run, a classifier categorises every `Assert:` into one of these classes:

- **Deterministic** (resolved in-browser, no AI — fast, free, stable):
  - `text-present` / `text-absent` — exact/!exact visible text
  - `url-contains` — substring of the URL
  - `element-state` — visible / hidden / enabled / disabled / checked
  - `count` — number of matching elements
- **AI-routed** (sent to Claude — use only when truly needed):
  - `semantic` — meaning-based ("the error message is friendly")
  - `visual` — appearance-based ("the layout isn't broken", WCAG checks)

**Write assertions to fall into a deterministic class whenever possible.** They are
faster, cost nothing, and never flake. Examples that classify deterministically:

```markdown
- Assert: page title contains "Dashboard"
- Assert: URL contains /checkout
- Assert: "Submit" button is visible
- Assert: "Sold out" badge is hidden
- Assert: submit button is disabled
- Assert: 3 product cards are visible
- Assert: page does not contain "Error"
```

Reserve AI assertions for things only a human/model can judge:

```markdown
- Assert: the hero image is not distorted
- Assert: the confirmation message reads as friendly and reassuring
- Assert: page passes WCAG AA
```

---

## Credentials & secrets (environment variables)

`${VAR}` references in step targets/values **and** in frontmatter strings (including `auth:`)
are expanded from `process.env` at run time. Unset variables are left intact and warned about
(so a typo is visible, not silently empty). **Secrets are referenced only via `${VAR}` — never
inline them** in a `.qa.md`, so test files stay committable.

```markdown
- Navigate to ${BASE_URL}/account
- Fill password with: ${QA_PASS}
```

Where the values come from, in precedence order (highest wins):

1. **Shell environment** — and in CI, the CI secret store. Always wins.
2. **`--env path/to/.env`** — an explicit env file.
3. **`.qa/.env`** — a gitignored, project-root file qa-runner auto-loads every run. This is the
   canonical place to put local test-target credentials. (It is qa-runner's own file — *not*
   your app's root `.env`.) The Companion UI can edit it under Settings → Test credentials.

---

## AI provider (pluggable)

AI assertions, generation, and self-healing run through a pluggable provider. Choose one
with `--provider`, the `QA_RUNNER_PROVIDER` env var, or the UI Settings page (persisted to
`~/.qa-runner/config.json`). Default is `copilot` (the no-key path).

| `--provider` | Auth | When to use |
|--------------|------|-------------|
| `copilot` *(default)* | **none** — your local GitHub Copilot login | No API key. Drives the official `copilot` CLI; pick a model with `copilotModel` (`copilot help` lists them). |
| `anthropic` | `ANTHROPIC_API_KEY` (shell → `--env` → config) | Hosted Claude SDK; reports token usage. Falls back to the local `claude` CLI if no key. |
| `openai` | `OPENAI_API_KEY` (+ optional `OPENAI_BASE_URL`) | OpenAI, Azure OpenAI, GitHub Models, or any OpenAI-compatible / local endpoint. |
| `claude-code` | **none** — your local Claude Code login | No API key. Drives the local `claude` CLI. |

**No-key path (recommended for Copilot users):** install and sign in to the GitHub Copilot
CLI, then run `qa-runner run --provider copilot`. Screenshot-based checks (`--strict-semantic`
visual assertions, self-heal, generation) need a vision-capable model such as
`claude-sonnet-4.5` or `gpt-4o`; text/snapshot assertions work on any model. CLI providers
report no token counts and spawn one process per call.

---

## CLI reference

```
qa-runner run [input]          Run tests. No input → every .qa.md in the project.
                               A file or folder → just that file/subtree.
qa-runner list [input]         List discovered .qa.md files (add --json for tooling)
qa-runner generate <url>       Generate a .qa.md test file from a live URL
qa-runner record <url>         Record browser actions into a .qa.md file
qa-runner login [url]          Log in by hand once; save the session for future runs.
                               --suite <path> keys it to a suite's auth: block;
                               --output <path> saves a storageState for auth.sessionFile.
qa-runner ui                   Launch the companion web UI
qa-runner mcp                  Start the MCP server (stdio) for agents
qa-runner install-browsers     Download the Chromium build Playwright needs (one-time)
```

### `run` options (most useful for agents)

| Option                 | Default          | Meaning |
|------------------------|------------------|---------|
| `--engine <e>`         | `playwright`     | `playwright` or `chrome`. |
| `--provider <id>`      | `copilot`        | `copilot` \| `anthropic` \| `openai` \| `claude-code`. `copilot`/`claude-code` need no API key. |
| `--devices <group>`    | `desktop`        | `desktop` \| `mobile` \| `tablet` \| `all`. |
| `--device <name>`      | —                | A specific device, e.g. `"iPhone 14 Pro"`. |
| `--output <path>`      | `qa-report.html` | Report path. |
| `--format <fmt>`       | `html`           | `html` \| `json` \| `markdown`. Use `json` to parse results. |
| `--tag <tag>`          | —                | Run only tests with this tag (e.g. `smoke`). |
| `--group <pattern>`    | —                | Run only tests in a group/folder (e.g. `src/checkout`). |
| `--no-headless`        | headless         | Show the browser window. |
| `--baseline <dir>`     | —                | Pixel-diff screenshots against a baseline dir. |
| `--network <profile>`  | —                | `fast` \| `slow-3g` \| `offline`. |
| `--strict-semantic`    | off              | Route low-confidence classifications to the AI evaluator (recommended in CI). |
| `--no-heal`            | heal on          | Disable self-healing of failed steps. |
| `--env <path>`         | —                | Load a `.env` file before running. |

The process exit code is non-zero when any test fails — use it as the CI gate. The JSON
report (same path with `.json`) contains per-step results, timings, and AI explanations.

---

## Best practices (for seamless, reliable runs)

Follow these so test runs are fast, cheap, and don't flake:

1. **Always set `base_url` in frontmatter** and use **relative paths** in `Navigate`.
   This keeps suites portable across environments (`--env`/`${VAR}`).
2. **Prefer deterministic assertions.** Phrase checks around exact text, URL substrings,
   element visibility/enabled/checked state, or counts. Reserve `semantic`/`visual`
   assertions for things that genuinely require judgement. This is the single biggest
   lever for speed, cost, and stability.
3. **One behaviour per test.** Keep each `## Test:` focused on a single user-visible
   outcome. Small tests localise failures and make self-healing reliable.
4. **Order steps as a real user would**, and assert *observable* state after each
   meaningful action (navigation, click, submit) rather than only at the end.
5. **Use `depends_on` for flows**, not giant tests. e.g. a checkout test that depends on an
   add-to-cart test. Dependent tests are skipped (not failed) if the prerequisite fails,
   keeping the report readable. **Don't write login as test steps** — put it in `auth:`
   frontmatter (next point) so it's cached instead of re-run in every browser context.
6. **Never hardcode secrets, and let `auth:` handle login.** Use `${VAR}` for credentials and
   tokens (kept in `.qa/.env` or the shell), and put login in `auth:` frontmatter — the session
   is cached and shared across suites/runs automatically, and email-first (two-step) forms work
   out of the box. For SSO/OTP or forms the heuristics can't drive, run `qa-runner login` once
   (or use `sessionFile`). If you recorded a flow, the recorder already converts its login into
   an `auth:` block for you.
7. **Reference elements by their visible label or accessible name** ("Add to cart",
   "Email", "Search"). Avoid brittle CSS/XPath-style descriptions — the engine resolves
   from the accessibility tree and visible text.
8. **Name every screenshot meaningfully** (`checkout-empty-cart`, not `shot1`) so the
   report and any baseline diffs are legible.
9. **Tag smoke tests** (`tags: [smoke]`) and set `priority`, so CI can run a fast subset
   with `--tag smoke`.
10. **Make assertions specific and falsifiable.** "Assert: the page looks good" gives the
    evaluator nothing to check. "Assert: the success banner shows 'Order placed'" does.
11. **Co-locate tests with the code they exercise** in a `.qa/` folder
    (`src/checkout/.qa/…`), one suite per file — running `qa-runner run src/checkout` then
    runs just that feature. A root `.qa/config.yml` can hold shared `base_url`/`auth`/`tags`;
    `_`-prefixed folders (e.g. `_shared`) are skipped during discovery.
12. **In CI, run with `--strict-semantic` and `--format json`**, and gate on the exit
    code. Pin a device with `--device` or `--devices` for reproducibility.
13. **Bootstrap, then refine.** Use `qa-runner generate <url>` to get a first draft, then
    tighten assertions into deterministic forms and remove redundant steps.
14. **Keep `Wait` steps rare and specific.** Prefer asserting on a visible result
    ("Assert: results are visible") over fixed sleeps; use `Wait: 2s` only as a last resort.

---

## Authoring workflow for an agent

1. Read the target page/feature (URL, key elements, expected outcomes).
2. Create a `.qa/` folder next to the code (`src/<area>/.qa/<area>.qa.md`) with `base_url`
   + a `## Test:` per user-visible behaviour.
3. Phrase assertions deterministically; add `tags`/`priority`.
4. Validate the file (MCP `validate_qa_test`, or just re-read the grammar above) — ensure
   every step starts with a known verb and metadata precedes steps.
5. Run it: `qa-runner run src/<area>/.qa/<area>.qa.md --format json` (or MCP `run_qa_tests`,
   or just `qa-runner run` to run the whole project).
6. Read the JSON report; for any failure, use the step's explanation to fix the step or
   the assertion, then re-run.
