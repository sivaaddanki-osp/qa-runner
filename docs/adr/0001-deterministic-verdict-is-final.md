# Deterministic assertion verdicts are final — the AI cannot overturn them

When a deterministic check fails an assertion, Claude is consulted only for a
human-readable explanation and an independent second opinion; the step stays
failed even if Claude disagrees. We chose this over letting Claude re-evaluate
and overrule because a QA tool must keep a human in the loop on disputed
verdicts: a silent AI fail→pass flip could mask a real defect behind a
plausible-sounding judgment. Disagreements are surfaced instead — the step is
badged "needs review" in the report with both views shown, counted as
`det_mismatch` in `stats.json`, and treated as failed by the CI exit code.

## Considered Options

- **Claude can overrule** (rejected): protects against classifier
  param-extraction errors causing false failures, but gives the AI final say
  over a check that was chosen precisely for being deterministic.
- **Fail with templated message, no AI call** (rejected): fastest, but reports
  lose the readable explanation and there is no signal when the classifier is
  systematically wrong.

## Consequences

- False deterministic failures (bad param extraction) surface as needs-review
  items rather than self-healing; fixing them means fixing the classifier, with
  `det_mismatch` as the tracking metric.
- The escalation Sonnet call happens only on the failure path, so the fast path
  keeps zero API calls.
