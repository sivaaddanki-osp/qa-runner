# qa-runner

**AI-powered visual QA automation — write tests in Markdown, let Claude evaluate them.**

qa-runner reads `.qa.md` test files written in plain English, drives a real browser via Playwright, and uses Claude to interpret steps, detect visual anomalies, and produce rich HTML reports. No code required to write tests.

---

## Table of Contents

- [Features](#features)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Writing Tests](#writing-tests)
  - [Frontmatter](#frontmatter)
  - [Test Cases](#test-cases)
  - [Step Reference](#step-reference)
- [CLI Reference](#cli-reference)
  - [run](#run-default)
  - [generate](#generate)
  - [record](#record)
- [Device Profiles](#device-profiles)
- [Reports](#reports)
- [Features In Depth](#features-in-depth)
  - [AI Anomaly Detection](#ai-anomaly-detection)
  - [Self-Healing Tests](#self-healing-tests)
  - [Accessibility Testing](#accessibility-testing)
  - [Regression Testing](#regression-testing)
  - [Watch Mode](#watch-mode)
  - [Network Emulation](#network-emulation)
  - [Authentication Caching](#authentication-caching)
  - [Notifications](#notifications)
- [Configuration](#configuration)
- [Project Structure](#project-structure)

---

## Features

| Feature | Description |
|---|---|
| **Natural-language tests** | Write test steps in plain English inside `.qa.md` files |
| **AI step interpretation** | Claude reads the screenshot and evaluates each assertion |
| **Anomaly detection** | Claude flags visual/functional issues independent of pass/fail |
| **Self-healing** | On failure, Claude suggests the corrected step text |
| **Multi-device** | Run against desktop, mobile, and tablet profiles in one command |
| **Accessibility** | Built-in WCAG AA checks via axe-core |
| **Regression diffs** | Pixel-level comparison against a baseline with diff overlays |
| **Rich HTML reports** | Device matrix, anomaly gallery, lightbox screenshots, a11y violations |
| **Watch mode** | Re-run tests automatically when files change |
| **Network emulation** | Simulate fast, slow-3G, or offline conditions |
| **Test generation** | Point at a URL and have Claude write the `.qa.md` for you |
| **Test recording** | Record a browser session and export it as a `.qa.md` |
| **Notifications** | Post results to Slack or Microsoft Teams |

---

## Installation

```bash
npm install -g qa-runner
```

Requires Node.js 18+ and an Anthropic API key:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

---

## Quick Start

```bash
# 1. Generate a test file from an existing URL
qa-runner generate https://example.com --output smoke.qa.md

# 2. Run it
qa-runner smoke.qa.md

# 3. Open the report
open qa-report.html
```

Or write a test file manually:

```markdown
---
suite: Login Flow
base_url: https://example.com
---

## Test: Successful Login
priority: high
tags: [smoke]

- Navigate to /login
- Fill email: user@example.com
- Fill password: secret
- Click: Sign In
- Assert: Dashboard visible
- Screenshot: post-login
```

```bash
qa-runner login.qa.md --devices mobile --output report.html
```

---

## Writing Tests

### Frontmatter

Each `.qa.md` file starts with a YAML frontmatter block that configures the suite.

```markdown
---
suite: Checkout Flow
base_url: https://example.com
tags: [smoke, regression]
devices: [desktop, mobile]
network: slow-3g
auth:
  username: user@example.com
  password: secret
  loginUrl: https://example.com/login
  cookieFile: ./cookies.json
---
```

| Field | Description |
|---|---|
| `suite` | Suite display name |
| `base_url` | Base URL for all relative navigation steps |
| `tags` | Suite-level tags for filtering |
| `devices` | Device filter (overrides CLI `--devices` for this suite) |
| `network` | Network profile: `fast`, `slow-3g`, or `offline` |
| `auth.username` | Login username |
| `auth.password` | Login password |
| `auth.loginUrl` | URL to POST credentials to |
| `auth.cookieFile` | Path to a saved cookie file |

### Test Cases

Each test case starts with `## Test: <name>` followed by optional metadata and a step list.

```markdown
## Test: Add Item to Cart
priority: high
tags: [smoke]
devices: [mobile]
depends_on: Successful Login
sla: 5000ms

- Navigate to /products
- Click: Blue Widget
- Click: Add to Cart
- Assert: Cart count updated to 1
- Screenshot: cart-badge
```

| Field | Description |
|---|---|
| `priority` | `low`, `medium`, `high`, or `critical` |
| `tags` | Test-level tags (combined with suite tags for filtering) |
| `devices` | Override device list for this test only |
| `depends_on` | Skip this test if the named test failed |
| `sla` | Expected max duration in ms (e.g., `3000ms`) |
| `network` | Override suite-level network profile |

### Step Reference

| Step | Example |
|---|---|
| Navigate | `Navigate to /dashboard` |
| Click | `Click: Submit Button` |
| Fill | `Fill email: user@example.com` |
| Fill (env var) | `Fill password with ${APP_PASSWORD}` |
| Select dropdown | `Select: Monthly from billing-cycle` |
| Hover | `Hover: Tooltip Icon` |
| Scroll | `Scroll: Footer` or `Scroll down` |
| Wait (time) | `Wait: 2000` |
| Wait (element) | `Wait: .results-list` |
| Assert text | `Assert: Welcome, Alice visible` |
| Assert WCAG | `Assert: page passes WCAG AA` |
| Screenshot | `Screenshot: confirmation-screen` |

Claude evaluates every `Assert` and `Screenshot` step using a real screenshot of the browser at that point — no brittle CSS selectors or XPath required.

---

## CLI Reference

### run (default)

```bash
qa-runner [input] [options]
```

Executes tests from a `.qa.md` file or a directory containing `.qa.md` files.

| Option | Default | Description |
|---|---|---|
| `--engine` | `playwright` | Browser engine: `playwright` or `chrome` |
| `--devices` | `desktop` | Device group: `desktop`, `mobile`, `tablet`, or `all` |
| `--device` | — | Single device name, e.g. `"iPhone 14 Pro"` |
| `--output` | `qa-report.html` | Report output path |
| `--format` | `html` | Report format: `html`, `json`, or `markdown` |
| `--watch` | — | Re-run tests on file change |
| `--headless` | `true` | Run browser headlessly |
| `--baseline` | — | Directory of baseline screenshots for regression diffs |
| `--network` | — | Override network profile: `fast`, `slow-3g`, or `offline` |
| `--notify` | — | Post results to `slack` or `teams` (requires `QA_WEBHOOK_URL`) |
| `--route` | — | Filter tests by route pattern (e.g. `/checkout`) |
| `--tag` | — | Filter tests by tag (e.g. `smoke`) |
| `--ab-url` | — | Second URL to compare against for A/B testing |
| `--env` | — | Path to a `.env` file to load before running |

Exit code `0` = all passed, `1` = one or more failed.

**Examples:**

```bash
# Run all tests in the .qa/ folder on mobile devices
qa-runner .qa --devices mobile

# Run only smoke-tagged tests headlessly with a JSON report
qa-runner .qa --tag smoke --format json --output results.json

# Compare against a saved baseline for regression detection
qa-runner .qa --baseline ./baseline-screenshots

# Watch for changes and notify Slack on completion
QA_WEBHOOK_URL=https://hooks.slack.com/... qa-runner .qa --watch --notify slack
```

### generate

```bash
qa-runner generate <url> [--output <path>]
```

Takes a screenshot of `<url>` and sends it to Claude, which generates a ready-to-use `.qa.md` file covering smoke tests, functional checks, and visual assertions.

```bash
qa-runner generate https://example.com/pricing --output pricing.qa.md
```

### record

```bash
qa-runner record <url> [--output <path>]
```

Opens a browser and records your click and form-input interactions, then exports them as a `.qa.md` test file.

```bash
qa-runner record https://example.com/checkout --output checkout.qa.md
```

---

## Device Profiles

### Groups (use with `--devices`)

| Group | Devices Included |
|---|---|
| `desktop` | Desktop (1280×800) |
| `mobile` | iPhone 14 Pro, Pixel 7 |
| `tablet` | iPad Air |
| `all` | All of the above |

### Individual Devices (use with `--device`)

| Name | Viewport |
|---|---|
| `desktop` | 1280×800 |
| `desktop-hd` | 1920×1080 |
| `iphone-14-pro` | 393×852 |
| `iphone-se` | 375×667 |
| `pixel-7` | 412×915 |
| `galaxy-s23` | 360×780 |
| `ipad-air` | 820×1180 |
| `surface-pro` | 912×1368 |

---

## Reports

### HTML Report

The default output is a self-contained HTML file with:

- **Summary cards** — total passed, failed, skipped, anomalies, and duration
- **Device matrix** — grid showing pass/fail per test per device
- **Step-by-step results** — each step's status, Claude's explanation, and a screenshot thumbnail
- **Anomaly gallery** — visual/functional issues Claude flagged, with severity and suggested fixes
- **Accessibility panel** — axe-core violations (impact level, affected nodes, help link)
- **Regression diffs** — side-by-side baseline, current, and pixel-diff overlay images
- **Lightbox viewer** — click any screenshot to enlarge it

### JSON Report

```bash
qa-runner .qa --format json --output results.json
```

Flat structured output suitable for CI pipelines, dashboards, or downstream tooling. Includes all test results, anomalies, regression diffs, and run metadata.

---

## Features In Depth

### AI Anomaly Detection

After every step, Claude reviews the screenshot for visual or functional issues — independently of whether the test assertion passed. Anomalies are reported with:

- **Severity**: `low`, `medium`, or `high`
- **Description**: plain-English explanation of what looks wrong
- **Suggested fix**: Claude's recommendation for resolving the issue

A test can pass all its assertions and still surface anomalies (e.g., a misaligned layout, a disabled button that should be active).

### Self-Healing Tests

When a step fails, Claude analyzes the current screenshot and the failed step text, then suggests a corrected version:

```
Failed:  Click: Sign Up Button
Healed:  Click: Register Now
```

The healed step can be written back to the source `.qa.md` file automatically.

### Accessibility Testing

Add an assertion like:

```markdown
- Assert: page passes WCAG AA
```

qa-runner injects axe-core into the page and runs a WCAG 2.1 AA audit. Violations appear in the HTML report with impact level, affected HTML nodes, and a link to the axe documentation.

### Regression Testing

```bash
qa-runner .qa --baseline ./screenshots/baseline
```

Screenshots taken during the run are compared pixel-by-pixel against the baseline using pixelmatch. The HTML report shows:

- Baseline image
- Current image
- Diff overlay (changed pixels highlighted)
- Diff percentage and pixel count

### Watch Mode

```bash
qa-runner .qa --watch
```

Watches the input directory for changes to `.qa.md` files. Tests re-run automatically with a 300ms debounce. Press `Ctrl+C` to stop.

### Network Emulation

Simulate real-world network conditions:

| Profile | Bandwidth | Latency |
|---|---|---|
| `fast` | Unlimited | None |
| `slow-3g` | 500 kbps | 400ms |
| `offline` | 0 | — |

Set per-suite in frontmatter or globally with `--network`.

### Authentication Caching

Auth state (cookies, localStorage) is saved to disk after the first login and reused on subsequent runs (8-hour TTL). This avoids re-authenticating for every test run.

Configure via frontmatter:

```yaml
auth:
  username: user@example.com
  password: secret
  loginUrl: https://example.com/login
  cookieFile: ./auth-cache.json
```

### Notifications

Post a summary to Slack or Microsoft Teams after each run:

```bash
QA_WEBHOOK_URL=https://hooks.slack.com/services/... qa-runner .qa --notify slack
QA_WEBHOOK_URL=https://outlook.office.com/webhook/... qa-runner .qa --notify teams
```

The notification includes pass/fail counts, engine, and total duration.

---

## Configuration

For projects using a `.qa/` folder, place a `config.yml` file inside it to set defaults for all suites:

```yaml
# .qa/config.yml
base_url: https://example.com
tags: [smoke]
network: fast
auth:
  username: ${QA_USERNAME}
  password: ${QA_PASSWORD}
  loginUrl: https://example.com/login
```

Suite-level frontmatter overrides the global config. Test-level metadata overrides the suite.

---

## Project Structure

```
qa-runner/
├── src/
│   ├── types.ts                    # All shared interfaces and types
│   ├── cli.ts                      # CLI entry point (run / generate / record)
│   ├── runner.ts                   # Top-level orchestrator
│   ├── devices.ts                  # Device profiles and group resolvers
│   ├── engine/
│   │   ├── interface.ts            # IBrowserEngine contract
│   │   ├── playwright-engine.ts    # Playwright implementation (Chromium)
│   │   └── chrome-engine.ts        # Claude Code Chrome stub (future)
│   ├── parser/
│   │   ├── md-parser.ts            # Parse .qa.md files
│   │   └── folder-resolver.ts      # Resolve input paths and load config.yml
│   ├── orchestrator/
│   │   ├── claude-runner.ts        # Execute tests and call Claude API
│   │   └── self-healer.ts          # Suggest fixes for failed steps
│   ├── features/
│   │   ├── generator.ts            # Generate .qa.md from URL
│   │   ├── recorder.ts             # Record browser session to .qa.md
│   │   ├── regression-differ.ts    # Pixel-match baseline comparison
│   │   ├── auth-cache.ts           # Save and restore browser auth state
│   │   ├── notifier.ts             # Slack / Teams webhook notifications
│   │   └── watch-mode.ts           # File watcher (chokidar)
│   └── reporter/
│       ├── html-reporter.ts        # Handlebars HTML report generator
│       └── json-reporter.ts        # JSON report serializer
├── templates/
│   └── report.html.hbs             # HTML report Handlebars template
├── tests/fixtures/
│   └── example.qa.md               # Example test file
└── package.json
```

---

## Environment Variables

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | Required. Your Anthropic API key. |
| `QA_WEBHOOK_URL` | Slack or Teams incoming webhook URL for `--notify`. |
| Any custom var | Accessible in step values as `${VAR_NAME}`. |
