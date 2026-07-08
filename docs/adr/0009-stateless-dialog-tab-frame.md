# Per-step dialog / tab / frame handling is stateless

Native dialogs, multi-tab, and iframes are handled **per step**, with no persistent "current
page/frame" state in the engine:

- **Dialogs** — a `[dialog=accept|dismiss|accept:"text"]` modifier arms a one-shot
  `page.once('dialog', …)` handler immediately before the action that provokes it. A standalone
  `Accept dialog` / `Dismiss dialog` verb exists as an escape hatch (it arms the handler for the
  *next* step's action).
- **Tabs** — `[tab=N]` resolves the Nth page in the browser context for that step only.
- **Iframes** — `[frame="name"]` resolves a frame by name/url/title and runs that step's locator
  cascade scoped to it.

There is no `Switch to tab/iframe` verb and no current-surface that persists across steps. Each
step states the surface it needs; the default is the primary page + top frame.

## Considered Options

- **Stateful "current context"** (Selenium-style `Switch to iframe`, persisting until switched
  back, reset per test) — rejected for v1: iframes/multi-tab are rare in the target apps, and the
  stateful model costs real machinery (tracking the current page/frame, reset rules on navigate, page
  lifecycle). The per-step modifier is strictly less code and has no hidden state.
- **A standing context-level dialog auto-accept** — rejected: hides intent and would swallow dialogs
  a test means to assert on; the armed-one-shot model keeps the dialog tied to the step that causes it.

## Consequences

- A multi-step flow inside one iframe repeats `[frame=…]` on each step — verbose, but acceptable given
  how rarely iframes appear; revisit with a stateful model only if real usage demands it.
- The snapshot cache and the AI Evaluator operate on the **primary page**; an assert that needs to read
  a tab/frame must carry its own `[tab=]`/`[frame=]` (the deterministic assert methods accept it).
- The one-shot dialog handler is armed on the primary page; a `[dialog=…]` combined with `[tab=]` on the
  same step arms on the wrong page — a known edge left unsupported in v1.
- Stateless handling is naturally reentrant and needs no per-test reset.
