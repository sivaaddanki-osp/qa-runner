# Step modifier grammar: a trailing `[key=value, flag, …]` suffix, parsed deterministically; `Check` becomes a checkbox verb

A Step may carry a trailing **Step modifier** suffix — `[timeout=10s, within=header, soft, …]` —
that tunes how it runs without changing its natural-language target. One regex peels the suffix
off the line; the cleaned text is what `resolveStepType` and the verb regexes see, and what is
stored in `step.raw`. v1 keys: `timeout`, `nth`, `within`, `soft`, `optional`, plus the per-step
surface modifiers `dialog`, `tab`, `frame`.

**`step.raw` stays clean** (the suffix lives on a separate `TestStep.modifiers` field). This is the
load-bearing decision: the assertion **Classifier** keys its disk cache and Haiku prompt on
`step.raw`, so `Assert: X [soft]` and `Assert: X` share one classification — no cache churn, no
`CACHE_VERSION` bump, and the report shows the human instruction without the machine suffix.

The grammar also reassigns **`Check`**: it was an alias for `Assert`, but a checkbox action verb
was needed. `Check`/`Uncheck` are now checkbox actions; `Assert`/`Verify` remain the assert verbs.
This is a breaking change (pre-v1, so acceptable): existing `Check:` assertions migrate to `Assert:`.

## Considered Options

- **Inline natural-language controls** ("the second 'Add' button", "within the header") — rejected:
  ordinals/scope phrasing is exactly what the deterministic regex Parser cannot read; it would push
  parsing toward an AI model, which the project explicitly forbids.
- **Indented `key: value` sub-lines under each step** — rejected: equally deterministic but verbose,
  a multi-line departure from the one-line-per-step format, and no better for the cache-key property.
- **Modifier suffix kept inside `step.raw`, stripped at classify time** — rejected: would need the
  strip duplicated at three synchronized call sites plus a cache-version bump; keeping `raw` clean at
  the single parse site is strictly simpler.
- **Keep `Check` as an assert alias; add a different checkbox verb (`Tick`/`Toggle`)** — rejected:
  avoids the break but leaves a less obvious verb for the common "check this box" action; pre-v1 we
  preferred the clean grammar.

## Consequences

- An unrecognized token inside an already-committed modifier list is a **hard parse error**, never a
  silent ignore — a typo (`[timout=10s]`) fails loudly rather than quietly not applying.
- A trailing `[...]` that parses as zero modifiers is left attached to the target, so a CSS selector
  like `Click: [data-testid="x"]` is not mis-stripped.
- `within`/`nth`/`timeout` flow through `StepActOptions` into the engine's locator cascade; `nth`
  defaults to `.first()` so the default path is unchanged.
- `soft` and `optional` are not new step statuses — a failed soft/optional step is still `fail` at the
  step level but is excluded from (optional) or kept-but-non-halting in (soft) the test verdict.
- Modifier string values (`within`, `frame`, dialog text) are `${VAR}`-expanded; numeric ones are not.
