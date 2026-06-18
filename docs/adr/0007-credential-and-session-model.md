# Credential & session model: scripted `auth:` login + cached storageState; secrets via `${VAR}` + gitignored `.qa/.env`

Logging into the site under test is now uniform. A Suite declares a **Credential** in `auth:`
(`loginUrl` + `${VAR}` `username`/`password`, or an explicit `sessionFile`). Before the Suite's
Tests run, a scripted **Login** navigates to `loginUrl`, heuristically fills the password field and
the text/email input before it, and submits. The resulting authenticated **Session** (Playwright
storageState) is cached under `.qa-output/sessions/`, keyed by a hash of `loginUrl`+`username`, and
reused across Runs — re-logging in only when the session goes stale (a login form reappears).

**Secrets** are supplied uniformly: referenced in a `.qa.md` only via `${VAR}` (never inlined) and
resolved from the environment with precedence **shell env > `--env` file > a gitignored, project-root
`.qa/.env`** that qa-runner auto-loads every run. The Companion UI edits `.qa/.env` under Settings.

This supersedes the prior `auth:` frontmatter, which declared `{ username, password, loginUrl,
cookieFile }` and was documented as "automatic login" but never executed. Because it never shipped
working, there was no back-compat constraint: `cookieFile` is dropped in favor of `sessionFile`.

## Considered Options

- **Login written as ordinary test steps + `depends_on`** (rejected as the default): maximally
  flexible (any flow expressible, SSO/OTP included) and reuses the step grammar, but adds a second
  login concept and per-test session orchestration. We instead made declarative `auth:` the one
  blessed path for the username/password majority, with `sessionFile` as the escape hatch.
- **Per-call / per-suite login with no caching** (rejected): simplest, but re-logging in repeatedly
  defeats the run-speed work; storageState caching keyed by identity avoids it.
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
- Credential is currently **suite-level**. Per-test role switching (admin vs member within one
  Suite) would require re-login mid-suite and is deferred.
- `.qa/.env` is plaintext at rest on the developer's machine; the UI and docs flag this, and CI is
  expected to use real environment variables instead.
