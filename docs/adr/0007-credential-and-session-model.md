# Credential & session model: token injection + scripted `auth:` login + cached storageState; secrets via `${VAR}` + gitignored `.qa/.env`

> **Amended by [ADR-0010](./0010-hardened-deterministic-login.md)** (2026-07-03): scripted
> login hardened — selector cascades, email-first flows, concurrent completion signals
> replacing the sequential wait below, learned landing URL as automatic `validationUrl`,
> rich failure diagnostics, `qa-runner login` manual capture, recorder `auth:` emission.

Logging into the site under test is now uniform. A Suite declares a **Credential** in `auth:`,
choosing one of three paths ordered by speed:

1. **Token injection** (`auth.accessToken`) — a Bearer token or JWT is injected directly into
   the browser context (localStorage, `Authorization` header, optional cookie). No UI is touched.
   No session cache is written or read. This is the fastest path and the right default when the
   app issues short-lived tokens that can be pasted into `.qa/.env`.

2. **StorageState file** (`auth.sessionFile`) — a pre-captured Playwright storageState file
   (cookies + localStorage) is loaded into the browser context at launch. Skips scripted login.
   The escape hatch for SSO, OTP, and multi-step flows.

3. **Scripted UI login** (`loginUrl` + `username`/`password`) — navigates to `loginUrl`,
   heuristically fills the password field and the text/email input before it, and submits.
   The resulting authenticated **Session** (Playwright storageState) is cached under
   `.qa-output/sessions/`, keyed by a hash of `loginUrl`+`username`, and reused across Runs.

**Secrets** are supplied uniformly: referenced in a `.qa.md` only via `${VAR}` (never inlined) and
resolved from the environment with precedence **shell env > `--env` file > a gitignored, project-root
`.qa/.env`** that qa-runner auto-loads every run. The Companion UI edits `.qa/.env` under Settings.

This supersedes the prior `auth:` frontmatter, which declared `{ username, password, loginUrl,
cookieFile }` and was documented as "automatic login" but never executed. Because it never shipped
working, there was no back-compat constraint: `cookieFile` is dropped in favor of `sessionFile`.

## Token injection (`auth.accessToken`)

When `auth.accessToken` is set, `performLogin` bypasses the scripted login path entirely and
injects the token into the browser context in three layers simultaneously:

1. **`localStorage[tokenKey]`** on the app's origin — covers SPAs that read the token from
   `localStorage` on boot (e.g. React apps using `axios` with an interceptor).
2. **`Authorization: Bearer <token>`** header on every HTTP request from the context — covers
   apps that validate every API call with a Bearer token.
3. **Cookie** (name = `tokenKey`, domain = `auth.tokenDomain`) — only when `tokenDomain` is
   provided; covers apps that use an `HttpOnly` cookie for session management.

The injection sequence is: navigate to `validationUrl` (or `loginUrl` or `baseUrl`) to land on
the correct origin → set `localStorage` → set header → set cookie → `page.reload()` so the
app re-reads state. If `validationUrl` is set, the browser's URL after reload is checked; a
redirect away from `validationUrl` means the token was rejected and auth is reported as failed.

`tokenKey` defaults to `'authToken'`. Both `tokenKey` and `tokenDomain` support `${VAR}` expansion.

When `accessToken` is set, `username`/`password`/`loginUrl` are ignored and no storageState is
cached. The token is typically short-lived and comes from `.qa/.env` or a CI secret.

## Login completion detection (multi-strategy wait)

The original implementation declared login "done" when `domcontentloaded` fired and the password
field was no longer visible. Both signals are unreliable: `domcontentloaded` fires before SPA
JavaScript renders the authenticated UI, and the password field can disappear on an auth *error*
(form replaced by an error message) just as readily as on success.

`performLogin` now uses a **25-second budget** split across three ordered strategies, stopping as
soon as one fires:

1. **URL departure** — `waitForURL(url ≠ loginUrl)`. The fastest and most reliable signal for
   redirect-based auth (traditional server-render, OAuth callbacks). Fires the moment the browser
   navigates away from the login page, regardless of how long the destination takes to paint.

2. **Success selector** — `waitForSelector(auth.successSelector)` if the field is configured.
   For SPAs where authentication resolves in-place (URL never changes): point this at any element
   that is *only present when logged in*, e.g. `"[data-testid='user-avatar']"` or `"#dashboard"`.
   The engine waits up to 10 s (or remaining budget) for it to become visible.

3. **Network idle** — `waitForLoadState('networkidle')`. The fallback for XHR-based auth that
   changes neither the URL nor the DOM structure — catches token-refresh or cookie-set requests
   that must settle before session state is coherent.

After all three strategies have had their chance, the old "password field gone?" check still runs
as the final success verdict. This means the detection is layered: whichever strategy fires first
unblocks execution, and the verdict is still validated.

## Session validation via `validationUrl`

Previously, a cached session was considered valid purely by checking whether its cookies were
unexpired (by timestamp) and the file was under 8 hours old. A session can be cookie-timestamp
valid but revoked server-side, or the app's session TTL can be shorter than 8 hours.

When `auth.validationUrl` is set, qa-runner navigates to that URL **before** attempting any UI
login. If the browser lands on `validationUrl` without being redirected, the session is live and
UI login is skipped entirely. If the browser is redirected (to the login page or anywhere else),
the session is treated as expired and scripted login runs as normal. This is the same pattern
Cypress uses for `cy.session()` validation.

## Considered Options

- **Login written as ordinary test steps + `depends_on`** (rejected as the default): maximally
  flexible (any flow expressible, SSO/OTP included) and reuses the step grammar, but adds a second
  login concept and per-test session orchestration. We instead made declarative `auth:` the one
  blessed path for the username/password majority, with `sessionFile` as the escape hatch.
- **Per-call / per-suite login with no caching** (rejected): simplest, but re-logging in repeatedly
  defeats the run-speed work; storageState caching keyed by identity avoids it.
- **Single `domcontentloaded` wait post-submit** (superseded): the original approach; unreliable for
  SPAs and indistinguishable from a login error. Replaced by the multi-strategy wait above.
- **OS keychain for secrets** (rejected for v1): most secure, but heavy cross-platform work. A
  gitignored `.qa/.env` is file-based, identical in CLI and CI (CI uses real env), and good enough
  for Local Mode.
- **Auto-load the app's root `.env`** (rejected): would clash with the consuming app's own config
  and leak unrelated vars; qa-runner owns a dedicated `.qa/.env` instead.

## Consequences

- The cached Session is live auth state in `.qa-output/sessions/` — gitignored, never committed.
- Scripted login is heuristic (find the password input, the input before it, a submit-like control);
  forms it can't drive must use `auth.sessionFile`. Vision is not required for login.
- Login + session reuse are **Playwright-engine only**; the Chrome engine rejects them.
- `auth.validationUrl` is optional but strongly recommended whenever the app has a stable
  authenticated landing page. Without it, session validity is only checked by cookie timestamps.
- `auth.successSelector` is optional. Without it the SPA case falls through to the `networkidle`
  fallback, which is slower but still correct for most apps.
- Credential is currently **suite-level**. Per-test role switching (admin vs member within one
  Suite) would require re-login mid-suite and is deferred.
- `.qa/.env` is plaintext at rest on the developer's machine; the UI and docs flag this, and CI is
  expected to use real environment variables instead.
