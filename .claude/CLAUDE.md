# qa-runner — Claude Code Conventions

## Project Overview
AI-powered visual QA automation CLI. Discovers `.qa.md` test files across the project (any
`.qa/` folder or loose; see ADR-0006),
drives a browser via Playwright or Claude Chrome, and produces rich HTML reports with anomaly
screenshots and plain-English explanations.

## Code Style

### TypeScript
- **Airbnb style** via `eslint-config-airbnb-typescript/base` — always run `npm run lint` before committing
- **Prettier** with single quotes, trailing commas, 100-char print width — run `npm run format`
- **No `as` casts** — use type guards, narrowing, or discriminated unions instead
- **No `any`** — if a type is unknown, use `unknown` and narrow explicitly
- **No non-null assertions (`!`)** — check for null/undefined explicitly
- **Explicit return types** on all exported functions and class methods
- **`unknown` over `any`** for external/untyped data (API responses, axe-core results, etc.)

### Typing external data
When ingesting data from external sources (Claude API responses, axe-core, Playwright evaluate, etc.),
define explicit interfaces and use type guards to narrow:

```ts
// Bad
const result = await page.evaluate(() => window.axe.run()) as AxeResults;

// Good
function isAxeViolation(v: unknown): v is AxeViolation {
  return typeof v === 'object' && v !== null && 'id' in v && 'impact' in v;
}
const raw: unknown = await page.evaluate(...);
if (!Array.isArray(raw)) throw new Error('Expected array from axe');
const violations = raw.filter(isAxeViolation);
```

### File & Folder Conventions
```
src/
  types.ts           — all shared interfaces and types (no implementation)
  parser/            — .qa.md file and folder parsing
  engine/            — browser engine abstraction + implementations
  orchestrator/      — Claude API step interpretation + self-healing
  features/          — standalone feature modules (generator, recorder, etc.)
  reporter/          — report generation (html, json, markdown)
devices/
  profiles.ts        — device profile definitions and group resolvers
templates/
  report.html.hbs    — Handlebars HTML report template
tests/fixtures/      — example .qa.md files for manual testing
.claude/CLAUDE.md    — this file
```

### Naming
- Files: `kebab-case.ts`
- Classes: `PascalCase`
- Interfaces: `PascalCase` (no `I` prefix — except `IBrowserEngine` which is the engine contract)
- Functions/variables: `camelCase`
- Constants: `SCREAMING_SNAKE_CASE` for module-level lookup tables

### Imports
- Always use `.js` extension on relative imports (required for ESM)
- Group: 1) Node builtins, 2) external packages, 3) internal `../types.js`, 4) sibling modules
- No default exports except in `cli.ts`

## Architecture Decisions

### Engine abstraction
`IBrowserEngine` (src/engine/interface.ts) is the contract all engines implement.
The orchestrator only talks to `IBrowserEngine` — it never imports Playwright or Chrome directly.

### Claude API usage
- Model: `claude-sonnet-4-6`
- Each step: send screenshot (base64 PNG) + step text → Claude returns structured JSON action
- Define a strict response schema interface; use a type guard to validate the API response
- Never trust raw API response shapes — always validate before use

### No barrel `index.ts` files
Import directly from the file that owns the export. Barrels hide dependency structure.

## Running Checks
```bash
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
npm run format:check  # prettier --check
npm run check         # all three
```

Always run `npm run check` before considering a feature complete.
