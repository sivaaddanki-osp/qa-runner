# Hardened deterministic Login: field cascades, email-first flows, concurrent completion signals, learned landing URL, manual capture

Amends [ADR-0007](./0007-credential-and-session-model.md). Scripted Login kept failing or
stalling in the fresh (always-incognito) browser context opened per suite×device, and qa-runner
is a general-purpose tool — Login must work on arbitrary apps without per-app hand-tuning.
The Login flow is hardened while staying fully deterministic: **no AI in the login path**
(reaffirming ADR-0007's "vision is not required for login").

## Field detection: selector cascades

The old heuristic ("the first text/email input" + `input[type=password]`) is replaced by
ordered cascades where the strongest, author-declared signal wins first:

- **Username**: `autocomplete="username|email"` → `type=email` → `name*/id*` containing
  user/email/login → placeholder/aria-label matches → label lookup → the legacy
  first-text-input rung.
- **Password**: `type=password` → `autocomplete="current-password"` (a show-password toggle
  flips `type` to `text`; the autocomplete attribute survives).
- **Submit**: a submit button *inside the password field's own `<form>`* → any page-level
  submit → a button named like a login action (`SUBMIT_WORDS`) → Enter in the field.

## Page-state classification replaces the "no password ⇒ authenticated" shortcut

The old flow returned success whenever no password field was visible — silently passing on
email-first flows and on SPA login pages that hadn't rendered yet, then failing every test.
`performLogin` now classifies the login page (waiting up to 3 s for a slow form to render):

- **password-form** — fill and submit.
- **username-only-form** — *email-first flow*: fill username, continue, wait up to 10 s for
  the password step to appear, then fill and submit.
- **no-form** — "already authenticated" only when corroborated by URL departure from
  `loginUrl` or a visible `successSelector`; otherwise the Login **fails loudly**
  (`no login form found`). This is the one intentional strictness increase: a no-form login
  page with no corroboration used to silently pass. Session-seeded contexts normally redirect
  away from the login page, so real already-authed runs are unaffected.

## Concurrent completion race replaces the sequential 25s ladder

The three ordered strategies (URL departure → successSelector → networkidle, each eating its
own timeout) meant an unconfigured app always paid the slowest path. Completion signals now
race concurrently: URL departure, `successSelector`, the login form staying gone across two
polls with the document settled, and a cookie/localStorage mutation vs a pre-submit snapshot.
Whichever fires first unblocks execution; the verdict still validates (form gone or URL
departed, and no visible error text on the login page). Failures return `LoginOutcome`
diagnostics — final URL, page title, on-page error text, which signals timed out, attempt
count, screenshot — rendered in the HTML report's suite-skip block.

## Learned landing URL (automatic validationUrl)

ADR-0007 made `validationUrl` optional-but-recommended; without it, cached-session validation
was weak and slow. Now the post-login URL is **learned** on the first successful Login and
persisted in a meta sidecar next to the cached Session (`.qa-output/sessions/<id>.meta.json`:
landing URL, timestamp, duration, confirming signal). Later runs merge it as an automatic
`validationUrl` — a seeded session validates in **one navigation** with zero user config. An
explicitly configured `validationUrl` always wins over the learned one.

## Manual capture: `qa-runner login`

For flows the heuristic can never drive (SSO, OTP), `auth.sessionFile` required hand-crafting
a storageState file. `qa-runner login [url] [--suite <path>] [--output <path>]` opens a headed
browser, the user logs in by hand, and the storageState is saved where the runner already
looks: the session cache keyed by the suite's Credential (`--suite`), or an explicit file for
`auth.sessionFile` (`--output`). State is snapshotted every 2 s so closing the window saves
the last snapshot, and the landing URL is learned from navigation.

## Recorder emits `auth:`; parser warns on raw login steps

Recorded sessions used to serialize login as ordinary steps — no Credential, no Session cache,
a fresh UI login in every incognito context (a major source of the observed flakiness). The
recorder (CLI and UI bridge, now sharing `features/recorded-login.ts`) detects a login
sequence — username fill, password fill (`input.type === 'password'`, captured at record
time), submit — and replaces those steps with an `auth:` block. **The real secrets never
enter the `.qa.md`**: values are appended to the gitignored `.qa/.env` (append-only; matching
vars reused, conflicts suffixed `QA_USERNAME_2`; a warning fires if the project's `.gitignore`
doesn't cover it). The parser warns when a suite still logs in via raw steps without an
`auth:` block.

## Considered Options

- **AI-driven login fallback** (rejected for now): tier the heuristic with the orchestrator
  driving the login page from a screenshot when it fails. Maximally general, but adds latency
  and token cost to the most repeated setup step, and makes auth nondeterministic. The
  hardened heuristic + `qa-runner login` covers the space; revisit only with evidence of
  common forms both still can't drive.
- **Per-test `requires: auth` metadata** (rejected): Credential stays suite-level per
  ADR-0007; one scripted Login per unique Credential per Run, shared run-wide via the
  storageState cache.
- **Sequential wait ladder with tuned timeouts** (superseded): any ordering still charges
  unconfigured apps the slowest strategy's timeout; racing removes the ordering problem.

## Consequences

- Login on a no-form page without corroboration now fails instead of silently passing —
  configure `successSelector` for apps whose login URL legitimately shows no form when authed.
- `.qa-output/sessions/` now holds `<id>.meta.json` sidecars alongside session files; both are
  gitignored. Deleting the directory resets both cache and learned URLs.
- `IBrowserEngine.login` returns `LoginOutcome` (rich diagnostics) instead of a boolean.
- The recorder writes secrets to `.qa/.env` in the consumer project — append-only, names
  printed, values never logged.
- `features/auth-cache.ts` (unused since ADR-0007 shipped) is deleted.
