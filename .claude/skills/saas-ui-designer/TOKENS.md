# Token Architecture (Tailwind + React/Next)

## Layer 1 — CSS variables (globals.css)

All color flows through RGB-triple CSS variables so Tailwind opacity modifiers work
(`bg-accent/40`). Light in `:root`, dark under `html.dark` (class strategy), re-derived
with the same temperature rule — never numerically inverted.

```css
@layer base {
  :root {
    /* neutrals — every value tinted toward the accent's hue */
    --color-app: 249 247 243;        /* page canvas */
    --color-surface: 255 255 255;    /* cards */
    --color-surface-2: 244 241 236;  /* inset/hover */
    --color-surface-3: 235 231 224;  /* pressed/strong inset */
    --color-border: 233 229 222;     /* hairline */
    --color-border-strong: 211 205 196;
    --color-fg: 33 30 38;            /* ink */
    --color-fg-muted: 92 86 100;
    --color-fg-subtle: 144 137 152;
    /* accent + status: ALWAYS paired with a -soft tinted background */
    --color-accent: 91 33 182;       --color-accent-soft: 237 232 252;
    --color-accent-hover: 76 29 149; --color-accent-fg: 255 255 255;
    --color-success: 13 110 83;      --color-success-soft: 224 242 234;
    --color-danger: 179 27 64;       --color-danger-soft: 250 229 233;
    --color-warning: 156 96 8;       --color-warning-soft: 249 240 217;
    color-scheme: light;
  }
  html.dark { /* same keys, accent-warmed dark values, status hues lifted */ }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
  }
}
```

## Layer 2 — tailwind.config (semantic names + scale)

```ts
theme: { extend: {
  colors: { app: 'rgb(var(--color-app) / <alpha-value>)', /* …one per variable */ },
  fontSize: {  // named scale — ban ad-hoc text-[Npx]
    micro: ['0.625rem', { lineHeight: '0.875rem', letterSpacing: '0.02em' }],
    caption: ['0.6875rem', { lineHeight: '1rem' }],
    label: ['0.75rem', { lineHeight: '1.125rem' }],
    body: ['0.8125rem', { lineHeight: '1.25rem' }],
    title: ['0.9375rem', { lineHeight: '1.375rem', letterSpacing: '-0.01em' }],
    display: ['1.25rem', { lineHeight: '1.625rem', letterSpacing: '-0.02em' }],
    'display-lg': ['1.75rem', { lineHeight: '2.125rem', letterSpacing: '-0.025em' }],
  },
  transitionTimingFunction: { premium: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
}}
```

Fonts via `next/font` → CSS variables → `fontFamily: { sans/serif/mono: ['var(--font-…)'] }`.

## Layer 3 — component classes (@layer components)

Define once, reuse everywhere: `.card`, `.card-hover`, `.btn` + variants, `.input`,
`.chip`, `.skeleton`, plus the direction's signature (e.g. `.section-header` with an
`after:` hairline rule). Radii per direction (cards/controls/chips). Note: `@apply` only
resolves real utilities — plain CSS classes defined outside a `@layer` cannot be applied;
duplicate the declarations instead.

## Gotchas (learned the hard way)

- **Two `animate-*` utilities on one element conflict** — both set `animation`; the last
  class wins. Compose with a wrapper element or a custom multi-animation keyframe.
- **Tailwind config changes need a dev-server restart**; `@apply unknown-class` errors
  persist until then and 500 every page.
- **Never run `next build` while `next dev` is running** — they share `.next` and corrupt
  each other (`Cannot find module './NNN.js'`). Kill dev, `rm -rf .next`, restart.
- **No-flash persisted UI state** (theme, sidebar collapse): inline `<head>` script sets a
  class on `<html>` pre-hydration; CSS keys off that class (`[html.dark_&]:`-style
  variants), React state syncs on mount.
- **Inline styles can't use Tailwind tokens** — use `rgb(var(--color-accent))` in style
  attributes, SVG fills, and `conic-gradient()`.

## Restyle sweep checklist

1. Rewrite the CSS variables (instant whole-app shift) + tailwind scale. Restart dev.
2. `grep -rE '(green|red|blue|yellow|amber|violet|zinc|slate|gray)-[0-9]' src/` —
   migrate every stateful hit to semantic tokens. Watch for **dark-only classes leaking
   into light mode** (`bg-red-950/40`, `bg-amber-900/…` rendering as dark blobs on a
   light canvas) — these are bugs, replace with `-soft` tokens.
3. Migrate `text-[Npx]` to the named scale in files you touch.
4. Apply shape pass: card/control/chip radii, shadow policy, signature element.
5. Verify: typecheck + grep returns only data-viz exceptions + both themes eyeballed
   at desktop/mobile widths + reduced-motion emulation shows no movement.
6. Record an ADR naming the design language and its rules so it doesn't drift back.
