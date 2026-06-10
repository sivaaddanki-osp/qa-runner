---
name: saas-ui-designer
description: Design a fresh, distinctive UI for a SaaS app or restyle an existing one — design language, color tokens, typography, surfaces, and motion on a Tailwind + React/Next stack. Use when the user wants a new UI, a redesign/restyle, a design system or design language, says the app "looks bland/generic/like shadcn", or asks for better colors/fonts/spacing.
---

# SaaS UI Designer

Produces a coherent, distinctive design language — never stock-shadcn — and applies it
as CSS-variable tokens + Tailwind config + component classes.

## Process

### 1. Detect the mode

- **Restyle**: a UI exists. Read its token sources first (`globals.css`, `tailwind.config.*`,
  component classes) and inventory hardcoded palette classes (`grep -E '(green|red|blue|amber|violet|zinc|slate|gray)-[0-9]'`).
- **Fresh**: no UI yet. Identify the app's domain, primary screens, and data density needs.

### 2. Short taste interview (3–5 questions, one at a time, always with a recommendation)

1. **Direction** — offer 2–3 fitting personalities from [DIRECTIONS.md](DIRECTIONS.md),
   recommend one based on the domain (data-heavy tool → Editorial Instrument or Technical
   Console; CRM/ops → Warm Enterprise; consumer-adjacent → Playful Gradient; premium →
   Luxe Dark).
2. **Accent anchor** — keep an existing brand color, or propose one from the direction.
3. **Mode priority** — light-first, dark-first, or equal. Both ship; one leads.
4. **Density** — compact instrument vs comfortable reading (affects type scale + spacing).
5. (Restyle only) **Scope** — tokens-only refresh vs full sweep including layout/shape.

Skip the interview only if the user says "surprise me" — then pick the best-fit direction
and state why.

### 3. Build the token foundation

Follow the architecture in [TOKENS.md](TOKENS.md). Non-negotiables:

- **Temperature-match neutrals to the accent.** Tint every grey (text, borders, surfaces)
  a few degrees toward the accent's hue. This single rule kills the "template" look.
- **Semantic tokens only** for status/accent (`success/danger/warning/accent` + `-soft`).
  Raw palette classes are allowed only for non-semantic data-viz series.
- **Both themes from the same logic** — dark is not inverted light; re-derive it with the
  same temperature rule.
- **Named type scale** (`micro/caption/label/body/title/display/display-lg`) and three
  strict type roles: display face, UI face, mono (+ `tabular-nums`) for data literals.
- **One signature element** from the direction (serif numerals, ruled section headers,
  offset shadows, gradient keylines…) — the thing a user remembers.

### 4. Apply

- **Fresh**: shell first (nav, page chrome), then one fully-designed reference page,
  then component classes (`.card`, `.btn-*`, `.chip`, `.input`, `.section-header`).
- **Restyle**: tokens first (instant whole-app shift), then sweep hardcoded classes to
  tokens file-by-file, then shape/type/signature pass. Use the checklist in
  [TOKENS.md](TOKENS.md) — it also catches dark-only classes leaking into light mode.
- Motion: CSS/Tailwind keyframes only unless asked; always add a global
  `prefers-reduced-motion` kill switch.

### 5. Verify

- Typecheck/build passes; dev server compiles with zero CSS `@apply` errors
  (Tailwind config changes need a dev-server restart).
- `grep -E '(green|red|amber|violet|zinc|slate)-[0-9]'` over components returns only
  intentional data-viz exceptions.
- Eyeball both themes at 1280px and 375px; emulate reduced-motion (nothing moves).
- Record the language as a short ADR (rules: tokens-only status colors, type roles,
  radius scale) so future edits don't drift back to stock Tailwind.

## Hard rules (anti-generic checklist)

- Never ship default Tailwind `green-500/red-500` for status — pick direction-fit hues.
- Never mix temperatures (warm background + cold greys, or vice versa).
- Never more than 3 font families or 7 type sizes.
- Shadows are hierarchy, not decoration: pick hairline-first OR shadow-first, not both.
- Every interactive element gets hover/active/focus-visible states from tokens.
