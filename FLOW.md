# qa-runner — End-to-End Flow

## What it is
AI-powered visual QA CLI. You write tests in Markdown, it drives a real browser, asks Claude
whether each step passed, and produces an HTML report.

---

## The Flow

### 1. You write a `.qa.md` test file
Plain Markdown. YAML frontmatter sets the URL and tags; each `## Test:` block is a test case
with bullet-point steps.

```
---
suite: Checkout
base_url: https://myapp.com
---

## Test: Add to Cart
- Navigate to /product/123
- Click: Add to cart button
- Assert: cart badge shows 1
- Screenshot: cart-badge
```

---

### 2. `qa-runner run` picks it up
Point it at a file or a `.qa/` folder:
```
qa-runner run checkout.qa.md --devices mobile --tag smoke
```
Optional flags: `--engine playwright|chrome`, `--network slow-3g`, `--baseline ./prev-screenshots`,
`--visual`, `--no-heal`, `--watch`.

---

### 3. Parser reads the file
`src/parser/` — frontmatter + step text → typed `TestSuite → TestCase → TestStep` objects.
Filters by `--route` / `--tag` if provided.

---

### 4. Device matrix is resolved
`src/devices.ts` — `--devices desktop` expands to a list of device profiles (viewport, user-agent).
Every suite × device combination gets its own browser session.

---

### 5. Browser launches
`src/engine/playwright-engine.ts` or `chrome-engine.ts` — both implement the same `IBrowserEngine`
interface (navigate, click, fill, screenshot, ARIA snapshot, axe audit). The rest of the code
never touches Playwright/Chrome directly.

---

### 6. Steps execute + Claude evaluates
`src/orchestrator/claude-runner.ts` — for each step:

1. Browser executes the action (navigate, click, fill, scroll, …)
2. ARIA snapshot is captured (fast, no screenshot needed for most steps)
3. **Claude API call** — step text + ARIA snapshot (+ screenshot if `--visual`) → structured JSON:
   `{ status, explanation, anomaly, anomalySeverity, suggestedFix }`
4. For `Assert: page passes WCAG AA` — axe-core runs in the page instead, violations fed to Claude

Default mode uses ARIA + DOM (fast). `--visual` adds a screenshot to every Claude call (slower,
catches pixel-level issues).

---

### 7. Self-healing (on by default)
`src/orchestrator/self-healer.ts` — if a step fails, Claude suggests a corrected step and the
runner retries once automatically. Disable with `--no-heal`.

---

### 8. Regression diff (optional)
`src/features/regression-differ.ts` — if `--baseline <dir>` is set, current screenshots are
pixel-diffed against the baseline using `pixelmatch`. Diff images are written to `.qa-output/`.

---

### 9. Report is generated
`src/reporter/html-reporter.ts` + `json-reporter.ts`:

- **`qa-report.html`** — interactive dashboard: pass/fail per test × device, anomaly gallery with
  screenshots, a11y violations, regression diffs, durations
- **`qa-report.json`** — machine-readable version of everything above

---

### 10. Exit code + optional notification
Exit `0` = all pass. Exit `1` = any failure.
`--notify slack|teams` posts a summary to `$QA_WEBHOOK_URL`.

---

## Bonus commands

| Command | What it does |
|---|---|
| `qa-runner generate <url>` | Claude visits the URL and writes a `.qa.md` file for you |
| `qa-runner record <url>` | Opens a browser, records your clicks/fills, saves them as `.qa.md` |
| `qa-runner run --watch` | Re-runs on every file save |

---

## Key file map

| What | Where |
|---|---|
| CLI entry | `src/cli.ts` |
| Top-level orchestration | `src/runner.ts` |
| Markdown parser | `src/parser/md-parser.ts` |
| Browser interface contract | `src/engine/interface.ts` |
| Playwright engine | `src/engine/playwright-engine.ts` |
| Step execution + Claude calls | `src/orchestrator/claude-runner.ts` |
| Claude API client | `src/anthropic-client.ts` |
| Self-healer | `src/orchestrator/self-healer.ts` |
| HTML report | `src/reporter/html-reporter.ts` |
| Device profiles | `src/devices.ts` |
