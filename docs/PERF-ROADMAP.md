# qa-runner — Performance & Reliability Roadmap

This document captures the planned architectural changes to make qa-runner fast
and reliable enough to ship cross-team. It picks up after the prompt-caching +
model-tiering win (already landed in `anthropic-client.ts`).

> Status legend: ✅ shipped · 🚧 in progress · ⏳ planned

---

## ✅ #1 — Prompt caching + model tiering (shipped)

What changed:

- `callClaudeApi` now takes `{ userPrompt, systemPrompt, imageBase64, tier }`.
- Stable instruction text (role + JSON schema + project context) lives in the
  `system` field with `cache_control: { type: 'ephemeral' }`. Subsequent calls
  in the same 5-min window hit the prompt cache.
- ARIA-based asserts (`evaluateStepFromSnapshot`) route to **Haiku 4.5**.
  Visual asserts (`evaluateStep`), failure diagnosis (`evaluateFailure`), and
  self-heal route to **Sonnet 4.6**.

Expected impact: ~3–5× lower TTFT on default-mode runs after the first call;
~10× cheaper on the cached prefix. Real numbers come from the first benchmark
run — see the "Telemetry" section at the bottom for the metric to track.

Things to verify when first running this against the API:

- Confirm cache hits via `usage.cache_read_input_tokens` on the response (we
  don't log this yet — add a `--debug-claude` flag that prints token usage).
- If project context is short, the system prompt may be below Haiku's 2048-token
  minimum and caching silently no-ops. Either pad with a longer instruction
  block or accept the no-op (still correct, just slower).

---

## ✅ #2 — Deterministic-first assertions (biggest single win) — shipped

> Shipped 2026-06-10. Classifier strategy **B** as recommended below
> (`src/orchestrator/assertion-classifier.ts`, cache in `.qa-cache/`), resolvers
> in `src/engine/playwright-engine.ts`, routing in
> `src/orchestrator/assertion-resolver.ts`.
>
> **Deviation from the design below:** on deterministic fail, Claude does NOT
> get the final word. The det verdict is final; Claude provides an explanation
> + second opinion only, and disagreement is badged "needs review" in the
> report (`det_mismatch` in stats.json). See
> `docs/adr/0001-deterministic-verdict-is-final.md`.
> `--strict-semantic` raises the routing confidence bar from 0.7 to 0.9 rather
> than dual-running det + AI.

### Why

Most assertions in real QA suites are mechanical: "text X is visible", "URL
contains Y", "button is enabled", "no error toast". Sending these to Claude is
pure waste — they're sub-100ms in Playwright and never flake on semantics.

Today: every `assert` step hits Claude.
Goal: ≥70% of asserts resolved deterministically with zero API calls.

### Design

Introduce an **assertion classifier** that runs once at parse time per `.qa.md`
file (or on first encounter and caches the result alongside the parsed test).
The classifier maps each assert's natural-language form to one of:

| Class | Example | Resolver |
|---|---|---|
| `text-present` | "the heading 'Welcome' is visible" | `page.getByText(...).isVisible()` |
| `text-absent` | "no error toast appears" | wait + `count() === 0` |
| `url-contains` | "URL contains /dashboard" | `page.url().includes(...)` |
| `element-state` | "the Submit button is enabled" | `locator.isEnabled()` |
| `count` | "there are 3 result rows" | `locator.count()` |
| `semantic` | "the page looks broken", "the error message is friendly" | Claude (Haiku) |
| `visual` | "the layout matches the design" | Claude (Sonnet, visual mode only) |

Classifier strategy (pick one — recommend **B**):

- **A.** Regex/keyword heuristics over the assertion string. Cheap, no API call,
  ~80% accuracy. Risk: brittle, especially across languages.
- **B.** One Haiku call per `.qa.md` file at parse time that classifies all
  assertions in that file in a single shot. Cached on disk keyed by file hash
  so it only runs when the test file changes. Higher accuracy, ~1 API call per
  file per change. **Recommended.**
- **C.** Local small classifier (e.g. ONNX). Overkill for now.

### Implementation sketch

```
src/orchestrator/
  assertion-classifier.ts   — classify(testCase) → ClassifiedAssert[]
  assertion-resolver.ts     — resolve(classifiedAssert, engine) → AssertResult
  claude-runner.ts          — for each assert: try resolver first, escalate to Claude on miss
parser/
  md-parser.ts              — emit raw assertion text alongside parsed step
.qa-cache/
  <file-hash>.json          — cached classifications, gitignored
```

New types in `types.ts`:

```ts
type AssertClass = 'text-present' | 'text-absent' | 'url-contains' |
                   'element-state' | 'count' | 'semantic' | 'visual';

interface ClassifiedAssert {
  raw: string;
  class: AssertClass;
  params: Record<string, string>;  // extracted args, e.g. { text: 'Welcome' }
  confidence: number;
}
```

Engine contract extension (`IBrowserEngine`):

- `assertTextPresent(text: string): Promise<boolean>`
- `assertTextAbsent(text: string, withinMs: number): Promise<boolean>`
- `assertUrlContains(fragment: string): Promise<boolean>`
- `assertElementState(target: string, state: 'enabled' | 'disabled' | 'visible' | 'hidden'): Promise<boolean>`
- `assertCount(target: string, n: number): Promise<boolean>`

On classifier miss-confidence (< 0.7), fall back to Claude. On deterministic
fail, escalate to Claude for the human-readable explanation (so reports still
read well). The Claude path becomes the **slow path**, not the default.

### Effort & risk

- ~2 days of work. Mostly additive; no breaking changes to `.qa.md` syntax.
- Risk: classifier mis-classifies a semantic assert as text-present and the
  deterministic check passes when it shouldn't. Mitigation: when running in
  CI, support a `--strict-semantic` flag that always sends `semantic`-class
  asserts to Claude even if deterministic check passes.

### Done when

- ≥70% of asserts in `tests/fixtures/` resolve without an API call.
- Full-suite wall-clock time drops by ≥50% vs. current default mode.
- Reports show which path resolved each assert (badge: `det` / `ai`).

---

## ⏳ #3 — Browser pool / persistent context

### Why

`runner.ts` currently does `engine.launch()` per device per suite. Each launch
is ~1–2s on Windows. With 3 devices × 4 suites that's 12–24s of pure cold start.

### Design

Two-level pooling:

1. **Per-run pool.** Launch one chromium **per worker process**, reuse across
   all suites and devices in the run. Each device gets its own
   `browser.newContext(deviceOptions)` — ~50ms each.
2. **Cross-run daemon (optional, follow-up).** Long-lived `qa-runner serve`
   that keeps the browser alive between invocations and exposes it via
   `chromium.launchServer()` WebSocket. The CLI connects via
   `chromium.connect(wsEndpoint)`. Used by watch mode and the web UI.

### Implementation sketch

```
src/engine/
  browser-pool.ts            — manages a single Browser instance + context lifecycle
  playwright-engine.ts       — accepts an injected Browser (optional); falls back to launching
  daemon.ts                  — `qa-runner serve` command (follow-up phase)
```

New `BrowserPool` shape:

```ts
class BrowserPool {
  async acquire(device: DeviceProfile, network?: NetworkProfile): Promise<PlaywrightEngine>;
  async release(engine: PlaywrightEngine): Promise<void>;  // closes context, keeps browser
  async shutdown(): Promise<void>;                          // closes the browser
}
```

`runner.ts` refactor:

```ts
const pool = new BrowserPool({ headless: options.headless, disableCors: options.disableCors });
try {
  for (const suite of suites) {
    for (const device of devices) {
      const engine = await pool.acquire(device, network);
      try {
        // existing per-test loop
      } finally {
        await pool.release(engine);
      }
    }
  }
} finally {
  await pool.shutdown();
}
```

### Pitfalls to watch

- **Context isolation.** Each `newContext()` must NOT share storage with
  another. Verify with a test that sets a cookie in context A and asserts it's
  absent in context B.
- **CDP session leaks.** The network-emulation block in `launch()` attaches a
  CDP session then detaches it. With pooling, ensure detach happens on context
  close, not on browser close.
- **Crash recovery.** If the pooled browser crashes mid-run, the pool must
  detect (`browser.on('disconnected')`) and relaunch transparently.
- **Watch mode interaction.** The existing `chokidar`-based watcher should
  reuse the same pool across file-change runs — that's where the 1–2s cold
  start matters most for UX.

### Effort & risk

- ~1 day for the per-run pool. ~2 more days for the daemon.
- Low risk; well-trodden pattern.

### Done when

- Suite startup time drops to ≤200ms regardless of device count.
- `watch` mode re-runs in ≤1s after a `.qa.md` save (today: 3–5s).

---

## ⏳ #4 — Parallelism on independent axes

### Why

Currently `runner.ts` is fully sequential. With pooling in place, parallel
execution becomes safe and unlocks near-linear speedup with device count.

### Design

Two parallelization axes:

1. **Devices in parallel.** Each device gets its own context inside the pooled
   browser; all devices for a suite run concurrently. Already independent — no
   ordering dependency.
2. **Tests within a suite in parallel,** bounded by `--concurrency N`
   (default 4). Tests with `dependsOn` form a DAG; parallelize within levels.

Steps within a test stay **serial** — that's the user's mental model
(`- Click: foo`, then `- Assert: bar`).

### Implementation sketch

```
src/orchestrator/
  test-scheduler.ts          — topological sort by dependsOn → execution levels
  runner.ts                  — promise-pool over devices and over per-level test batches
```

Scheduler:

```ts
function scheduleTests(tests: TestCase[]): TestCase[][] {
  // Returns "levels" — array of arrays. Each inner array runs in parallel.
  // Level N+1 starts after every test in level N has finished.
}
```

Per-device parallelism in `runner.ts`:

```ts
await Promise.all(devices.map(async (device) => {
  const engine = await pool.acquire(device, network);
  try {
    for (const level of scheduleTests(suite.tests)) {
      await runWithConcurrency(level, concurrency, (test) =>
        claudeRunner.runTest(test, engine, device, baseUrl, suite.config.description)
      );
    }
  } finally {
    await pool.release(engine);
  }
}));
```

### Pitfalls to watch

- **Log interleaving.** The current stdout-based UI signaling
  (`__LIVE_SCREENSHOT__:`, `__HEAL_PROPOSED__:`) needs per-test prefixes so the
  web UI can demux: e.g. `__LIVE_SCREENSHOT__:<testId>:<path>`.
- **Heal-approval flow** (`waitForHealApproval`) consumes stdin globally. With
  parallel tests, two simultaneous heal proposals would race. Fix: queue heal
  proposals through a central `HealCoordinator` that serializes approvals.
- **API rate limits.** With N parallel tests × M asserts × Haiku → easy to hit
  Anthropic's per-minute token cap. Add a token-bucket limiter around
  `callClaudeApi` (default 50 req/s, configurable).
- **Anthropic prompt cache locality.** Each parallel call competes for the
  same 5-min cache; that's fine — cache is keyed by prefix content, not by
  caller.

### Effort & risk

- ~2 days. Heavier on the UI/logging side than the runtime side.
- Medium risk: the stdin/stdout protocol with the web UI is fragile and any
  parallelism change touches it.

### Done when

- A 4-device × 8-test suite runs in ~the time of the longest single test.
- Web UI correctly displays per-test live screenshots without crossing wires.

---

## ✅ Telemetry (cross-cutting) — shipped

> Shipped 2026-06-10 (`src/telemetry/run-stats.ts`, usage sink in
> `src/anthropic-client.ts`). Also records per-step phase timings
> (`actionMs`/`snapshotMs`/`apiMs`/`detMs` on `StepResult.phases`) and
> classifier cache hits/misses beyond the shape below.

A structured run-stats object emitted at the end of every run, written to
`.qa-output/<runId>/stats.json`:

```json
{
  "runId": "abc12345",
  "duration_ms": 18234,
  "claude": {
    "calls": 24,
    "cache_read_tokens": 12480,
    "cache_creation_tokens": 1872,
    "input_tokens": 3120,
    "output_tokens": 1840,
    "by_tier": { "haiku": 18, "sonnet": 6 }
  },
  "asserts": {
    "total": 32,
    "resolved_deterministic": 24,
    "resolved_ai": 8,
    "escalated_after_det_fail": 2
  },
  "browser": {
    "launches": 1,
    "contexts_created": 12,
    "avg_context_setup_ms": 48
  }
}
```

This is how we know each phase is actually delivering the wins it claimed.
Build this **before** #2 so we have a baseline for "X% of asserts hit Claude
today."

---

## Suggested sequencing

1. **Telemetry** (~½ day) — baseline numbers, hook into existing run flow.
2. **#2 Deterministic-first asserts** (~2 days) — biggest single win.
3. **#3 Browser pool** (~1 day) — kills cold start, prerequisite for #4.
4. **#4 Parallelism** (~2 days) — multiplies gains across devices/tests.
5. **Daemon mode** (~2 days, follow-up) — unlocks instant watch-mode re-runs.

Total: ~7–8 working days to a runner that handles a 50-test, 4-device suite in
under 2 minutes wall-clock with high reliability.
