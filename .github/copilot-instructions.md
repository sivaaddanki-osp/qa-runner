# qa-runner — Copilot Instructions

## What This Project Is

AI-powered visual QA automation CLI. Users write tests in `.qa.md` files (plain English markdown), qa-runner drives a real browser via Playwright, sends screenshots to Claude, and produces HTML/JSON reports. No CSS selectors or XPath required.

---

## Commands

```bash
# Development (no build step needed)
npm run dev -- smoke.qa.md          # run a qa.md file directly with tsx
npm run qa -- generate https://...  # alias for dev

# Checks (run all before committing)
npm run check                        # typecheck + lint + format:check
npm run typecheck                    # tsc --noEmit
npm run lint                         # eslint src/**/*.ts
npm run format                       # prettier --write src/**/*.ts

# Tests
npm test                             # vitest run (all tests)
npm run test:watch                   # vitest watch mode
npx vitest run tests/parser.test.ts  # run a single test file

# Build
npm run build                        # tsc → dist/

# Web UI (separate Next.js app in web/)
npm run web:install && npm run web   # install deps and start on :3000
```

---

## Architecture

The project has two independent sub-projects:

### CLI (`src/`)

Data flows: `.qa.md` file → parser → runner → orchestrator → engine → Claude API → reporter

```
src/
  types.ts              # ALL shared interfaces — single source of truth, no implementation
  cli.ts                # Commander entry point; only file with a default export
  runner.ts             # Top-level: resolves devices, iterates suites, calls orchestrator
  parser/
    md-parser.ts        # gray-matter frontmatter + step list → TestSuite
    folder-resolver.ts  # resolves .qa/ folder, loads config.yml, merges globals
  engine/
    interface.ts        # IBrowserEngine contract — orchestrator ONLY talks to this interface
    playwright-engine.ts
    chrome-engine.ts    # stub for Claude Code Chrome integration
  orchestrator/
    claude-runner.ts    # per-test: screenshot → Claude → StepResult; anomaly detection
    self-healer.ts      # on step failure: sends screenshot → Claude → healed step text
  features/
    generator.ts        # URL → screenshot → Claude → .qa.md
    recorder.ts         # Playwright CDP recording → .qa.md
    regression-differ.ts # pixelmatch baseline comparison
    auth-cache.ts       # saves/restores cookies+localStorage, 8h TTL
    notifier.ts         # Slack/Teams webhook POST
    watch-mode.ts       # chokidar with 300ms debounce
  reporter/
    html-reporter.ts    # Handlebars template rendering
    json-reporter.ts    # flat JSON serialization
```

### Web UI (`web/`)

Next.js 15 / React 19 / Tailwind app that wraps the CLI. API routes in `web/src/app/api/` spawn the CLI as a child process and stream stdout back to the browser. Key registries:
- `process-registry.ts` — tracks running CLI processes by run ID
- `recorder-registry.ts` / `preview-registry.ts` — manage live browser sessions
- `stdout-parser.ts` — parses CLI JSON output lines into structured events

---

## Key Conventions

### TypeScript Strictness
- **No `as` casts** (except after an explicit `typeof`/`null` guard — see `claude-runner.ts` for the approved pattern)
- **No `any`** — use `unknown` and narrow explicitly
- **No non-null assertions (`!`)**
- **Explicit return types** on all exported functions and class methods
- Type guards are preferred over casting for external data (API responses, axe-core results, `page.evaluate` returns)

### Imports
- Use `.js` extension on all relative imports (ESM requirement)
- Import order: Node builtins → external packages → `../types.js` → sibling modules
- **No barrel `index.ts` files** — import directly from the owning file

### Naming
- Files: `kebab-case.ts`
- Classes: `PascalCase`; Interfaces: `PascalCase` (no `I` prefix — `IBrowserEngine` is the sole exception)
- Functions/variables: `camelCase`; module-level lookup tables: `SCREAMING_SNAKE_CASE`

### Claude API Pattern
- Model: `claude-sonnet-4-6`
- Always send a base64 PNG screenshot + step text; expect a JSON response
- Define a strict response interface (`ClaudeStepResponse`), parse with a helper that handles markdown-fenced JSON, and validate with type guards before use — never trust the raw shape

### `.qa.md` Format
- YAML frontmatter block at the top (suite name, `base_url`, auth, devices, network)
- Test cases start with `## Test: <name>` followed by optional key:value metadata lines
- Steps are a bullet list; step type is inferred from the prefix (`Navigate to`, `Click:`, `Fill`, `Assert:`, `Screenshot:`, etc.)
- Config override priority: global `config.yml` < suite frontmatter < test-level metadata

### Engine Abstraction
New browser engines must implement `IBrowserEngine` (`src/engine/interface.ts`) — the orchestrator and all features depend only on that interface, never on Playwright directly.

### Test Fixtures
`tests/fixtures/*.qa.md` are example test files for manual testing of the parser. Unit tests live in `tests/` and use Vitest with `globals: true`.

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key |
| `QA_WEBHOOK_URL` | No | Slack or Teams webhook for `--notify` |
| Any custom var | No | Accessible in step values as `${VAR_NAME}` |
