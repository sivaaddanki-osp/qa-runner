# Use Case Report: qa-runner
## AI-Powered Visual QA for Teams Without a QA Budget

---

## Idea Title

**"Your First QA Engineer Costs $20/month"**
*Replacing the need for a dedicated QA hire with an AI-driven test automation tool that anyone on the team can use — no test engineering experience required.*

---

## Problem / Opportunity

### The Reality for Small Engineering Teams

The majority of software startups and small product teams ship without a dedicated QA engineer. This is not a choice made out of indifference — it is a budget constraint. A mid-level QA engineer costs $70,000–$110,000 per year in salary alone. For a team of three to five engineers trying to reach product-market fit, that hire simply does not happen.

The consequences are predictable and painful:

- **Bugs reach production** that a 20-minute manual test session would have caught.
- **Developers test their own code**, which is the least effective form of QA — the person who wrote the bug rarely finds it.
- **Regression testing is skipped** before releases because there is no time and no process.
- **Visual and layout bugs are invisible** to automated unit tests and only surface when a customer screenshots a broken page.
- **Mobile testing is an afterthought** — a developer checks the site on their own phone, if at all.
- **Accessibility is never tested** — not because teams don't care, but because it requires specialist knowledge and tooling.

### The Existing Tooling Gap

Traditional test automation tools were not designed for teams without QA expertise:

| Tool | Problem |
|---|---|
| Selenium / Cypress / Playwright | Requires writing code; tests break constantly as UI changes |
| Manual QA services | Expensive, slow turnaround, not integrated into CI |
| No-code test recorders | Brittle; still require maintenance; no intelligence |
| Hiring a contractor | $80–$150/hr, inconsistent, knowledge leaves with them |

The core issue is not a lack of tools — it is that every existing option requires either significant engineering time, specialist knowledge, or a budget the team does not have.

### The Opportunity

Claude's vision capabilities create an entirely new category of QA tooling. An AI that can *look* at a browser screenshot and determine whether a test passed — the same way a human QA analyst would — eliminates the need for brittle CSS selectors, XPath queries, and test code maintenance. Combined with natural-language test authoring, this makes robust QA accessible to any team member, including product managers, designers, and founders.

---

## Proposed AI Solution

### What qa-runner Does

qa-runner is a CLI tool that turns plain-English test descriptions into fully automated, AI-evaluated browser tests. A developer or product manager writes a test file in Markdown — the same format they already use for documentation — and the tool handles everything else.

**Generating a test file with Claude**

Paste the following prompt into Claude with your feature description at the bottom to generate a ready-to-use `.qa.md` file:

```
You are a QA engineer writing tests for qa-runner, an AI-powered visual test runner.
Your job is to produce a single `.qa.md` file for the feature described below.

FORMAT RULES

The file must start with a YAML frontmatter block, then one or more test cases.

---
suite: <Suite Name>
base_url: <https://your-app.com>
tags: [smoke, regression]
devices: [desktop, mobile]
---

## Test: <Test Name>
priority: high
tags: [smoke]
devices: [desktop, mobile]
depends_on: <Another Test Name>   ← optional
sla: 5000ms                        ← optional max duration

- <steps here>

STEP SYNTAX — use EXACTLY these formats

- Navigate to /path
- Click: Button Label
- Fill fieldname: value
- Fill fieldname with value
- Select: Option Label from selector-or-label
- Hover: Element Label
- Wait: 2000  (milliseconds)
- Wait: .css-selector
- Scroll: Element Label  or  Scroll down
- Assert: some visible text or condition
- Assert: page passes WCAG AA
- Screenshot: descriptive-name

RULES
- Every test must end with at least one Assert or Screenshot step
- Add a Screenshot after any important state change
- Cover the happy path, edge cases, empty states, and error states
- Use depends_on when a test requires a previous test's side-effects (e.g. login)
- Priorities: critical = auth/checkout/data loss, high = core flows, medium = secondary, low = cosmetic
- Do not invent URLs — use the base_url and relative paths

FEATURE TO TEST

<PASTE YOUR FEATURE DESCRIPTION HERE>

Output only the raw .qa.md file contents. No explanation, no markdown fences around the whole file.
```

---

**A complete test file looks like this:**

```markdown
---
suite: Checkout Flow
base_url: https://myapp.com
tags: [smoke, regression]
devices: [desktop, mobile]
---

## Test: Complete a Purchase
priority: critical
tags: [smoke]

- Navigate to /products
- Click: Add to Cart
- Click: Checkout
- Fill email: test@example.com
- Fill card number: 4242 4242 4242 4242
- Click: Place Order
- Assert: Order confirmation visible
- Screenshot: order-complete
```

Running `qa-runner checkout.qa.md` then:

1. Launches a real Chromium browser via Playwright
2. Executes every step (navigate, click, fill, etc.)
3. Takes a screenshot after each step
4. Sends each screenshot + the step text to Claude
5. Claude evaluates whether the assertion passes, flags any visual anomalies, and suggests fixes for failures
6. Generates a rich HTML report with screenshots, AI explanations, and a device matrix

### How It Addresses the Problem

| Problem | How qa-runner Solves It |
|---|---|
| Tests require engineering skills to write | Tests are plain English Markdown — anyone can write them |
| Tests break when UI changes | Claude reads the screenshot visually — no selectors to maintain |
| No mobile testing | Run against desktop, mobile, and tablet profiles in one command |
| Visual bugs missed by unit tests | Claude evaluates every screenshot for anomalies, independent of pass/fail |
| Regression testing skipped | Pixel-level baseline comparison built in — run before every release |
| Accessibility never tested | One assertion line (`Assert: page passes WCAG AA`) triggers a full axe-core audit |
| Failed tests are cryptic | Claude explains exactly what it saw and suggests a fix in plain English |
| Tests become stale and unmaintained | Self-healing: Claude detects what changed and rewrites the failing step |

### The Self-Healing Advantage

The single biggest reason test automation fails at small teams is maintenance cost. Every UI change breaks tests. Developers fix the code, then spend equal time fixing the tests — or they stop running them altogether.

qa-runner's self-healing feature changes this dynamic. When a step fails, Claude looks at the screenshot, compares it to the original step text, and suggests the corrected step:

```
Failed:   Click: Sign Up Button
Healed:   Click: Create Account
Reason:   The button label was updated in the last sprint.
          The new text "Create Account" is visible in the screenshot.
```

The healed step can be written back to the source file automatically. The test suite repairs itself.

---

## What Would Success Look Like

### For a 3-Person Startup (0 dedicated QA)

**Before qa-runner:**
- Bugs caught in production: ~4 per sprint
- Time spent on manual pre-release testing: 3–4 hours per developer per sprint
- Mobile and accessibility coverage: near zero
- Confidence on release day: low

**After qa-runner (30 days):**
- A `smoke.qa.md` file covering the 10 most critical user journeys
- Tests running automatically on each pull request via a single CI step
- Mobile coverage added in under an hour (add `devices: [mobile]` to frontmatter)
- Regression test suite with baseline screenshots so visual changes are caught before merge
- Pre-release checklist replaced by: "did the smoke tests pass?"

**Measurable targets:**
- Production bugs caused by regressions: reduced by 60–80%
- Pre-release manual testing time: reduced to under 30 minutes
- Time to write a new test: under 10 minutes for any team member
- Accessibility violations in production: zero WCAG AA critical issues

### For a 10-Person Scale-Up (1 part-time QA)

**Before qa-runner:**
- QA engineer manually tests 3–5 features per sprint
- Regression coverage exists but runs weekly at best
- Test maintenance consumes 30–40% of QA engineer's time

**After qa-runner:**
- QA engineer authors `.qa.md` files instead of writing Playwright/Cypress code
- Full regression suite runs nightly and on every PR — automated
- QA engineer's time shifts from execution to test strategy, edge case design, and exploratory testing
- Coverage increases 3–5x without increasing headcount

### Qualitative Markers of Success

- A product manager writes their first test without asking a developer for help
- A designer runs the test suite before signing off on a UI change
- A developer merges with confidence because the smoke tests passed
- "Did we break anything?" becomes a question answered by a dashboard, not a person

---

## Impact and Value

### Cost Comparison

| Approach | Annual Cost | Coverage | Maintenance |
|---|---|---|---|
| Junior QA Engineer | $70,000–$90,000 | Manual, limited | Human |
| QA Contractor (10 hrs/week) | $40,000–$78,000 | Intermittent | None (knowledge walks out) |
| Cypress/Playwright (self-managed) | $0 + 1–2 eng days/month | Code-based | High |
| qa-runner + Claude API | ~$50–$300/month* | Automated, visual, multi-device | Near zero (self-healing) |

*Estimated based on Claude API pricing for 500–2,000 test evaluations per month. Actual cost scales with test suite size and run frequency.

**For a team spending nothing on QA today, qa-runner delivers professional-grade regression coverage at the cost of a SaaS subscription.**

### Developer Productivity

Each production bug costs an engineering team an average of 4–8 hours to triage, reproduce, fix, and verify. At a blended engineering rate of $60/hour, a single production regression costs $240–$480. Preventing 5–10 regressions per month pays for the tooling many times over.

Beyond cost, there is a compounding quality benefit: teams that catch bugs earlier build better habits, write cleaner code, and ship with more confidence. Quality becomes a property of the development process, not a gate at the end.

### Accessibility and Risk Reduction

WCAG compliance is increasingly a legal requirement in the US, EU, and UK. A lawsuit related to web accessibility can cost $25,000–$100,000 in legal fees alone, before any settlement. qa-runner's built-in axe-core integration makes accessibility testing part of every test run — not a separate audit that happens once a year.

### Time to Value

A team can go from zero to a running test suite in under two hours:

| Step | Time |
|---|---|
| Install qa-runner and Playwright | 10 minutes |
| Generate initial tests from URL | 5 minutes (`qa-runner generate https://myapp.com`) |
| Review and customise the generated `.qa.md` | 20–30 minutes |
| Run the first test suite | 5 minutes |
| Add tests to CI pipeline | 15 minutes |
| **Total** | **~1 hour** |

---

## Technologies Used

### Core Runtime

| Technology | Role |
|---|---|
| **Node.js 18+** | Runtime — native ESM, `crypto.randomUUID`, `fs` promises |
| **TypeScript 5** | Type-safe codebase; strict mode; no `any`, no non-null assertions |

### AI

| Technology | Role |
|---|---|
| **Claude (claude-sonnet-4-6)** | Visual step evaluation, anomaly detection, self-healing suggestions, test generation |
| **Claude Code CLI** | Used as the API transport — no separate API key required; `claude -p` subprocess invocation |

### Browser Automation

| Technology | Role |
|---|---|
| **Playwright (Chromium)** | Browser launch, navigation, interaction, screenshot capture |
| **axe-core** | WCAG 2.1 AA accessibility auditing injected into live pages |

### Image Processing

| Technology | Role |
|---|---|
| **pixelmatch** | Pixel-level screenshot diffing for regression detection |
| **pngjs** | PNG buffer manipulation for diff overlay generation |

### Test Authoring & Parsing

| Technology | Role |
|---|---|
| **gray-matter** | YAML frontmatter parsing from `.qa.md` files |
| **js-yaml** | Global `config.yml` parsing for suite defaults |

### Reporting & Output

| Technology | Role |
|---|---|
| **Handlebars** | HTML report templating — self-contained single-file output |
| **chalk** | Terminal output formatting |
| **ora** | CLI progress spinners |

### Developer Experience

| Technology | Role |
|---|---|
| **commander** | CLI argument parsing (`run`, `generate`, `record` commands) |
| **chokidar** | File watching for `--watch` mode |
| **axios** | Slack / Teams webhook notifications |
| **tsx** | TypeScript execution without build step for development (`npm run dev`) |
| **ESLint (Airbnb)** | Code style enforcement |
| **Prettier** | Formatting |
| **Vitest** | Unit testing |

### Architecture Philosophy

qa-runner is intentionally built without a backend, database, or cloud dependency. Every test run is self-contained: the browser runs locally, Claude is called via subprocess, and the output is a single HTML file. This means it works in any environment — a developer laptop, a GitHub Actions runner, a private CI server — with no infrastructure to manage and no data leaving the team's environment except the Claude API calls.

---

## Summary

qa-runner is not a replacement for a senior QA engineer on a team that can afford one. It is a practical, immediate solution for the large majority of product teams that cannot — and for whom the alternative is no automated QA at all.

The combination of natural-language test authoring, AI visual evaluation, self-healing, and multi-device coverage compresses what would otherwise be months of test infrastructure work into a single afternoon. Teams get regression protection, accessibility coverage, and visual anomaly detection from day one, at a fraction of the cost of any human alternative.

The only thing it requires is a Markdown file and the willingness to describe what your product should do.

---

*Report prepared for internal evaluation and stakeholder review.*
*Tool: qa-runner v0.1.0 — Apache 2.0 License*
