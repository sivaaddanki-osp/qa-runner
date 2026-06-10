# The web dashboard uses an "editorial instrument" design language

> Status: superseded by [ADR-0003](0003-warm-enterprise-design-language.md)

The dashboard intentionally does not look like a stock shadcn/zinc admin panel.
The design language is "editorial instrument": creamy paper background with a
plum-warmed neutral ramp (every grey is tinted toward the violet accent's
temperature), Fraunces serif for titles, section headers and large stat
numerals, hairline borders carrying structure with shadows reserved for
floating layers (modals, drawers, toasts), and status colors as a print-like
set — viridian (pass), carmine (fail), ochre (warn) — instead of stock
green-500/red-500/amber.

Rules that follow from this decision:

- Status and accent colors come ONLY from the semantic tokens in
  `web/src/app/globals.css` (`success`/`danger`/`warning`/`accent` + `-soft`
  variants). Never reintroduce raw Tailwind palette classes (`bg-green-500`,
  `text-amber-400`, …) for stateful UI; non-semantic data-viz series colors are
  the only exception.
- Type roles are strict: Fraunces = display (titles, section headers, stat
  numerals); Inter = controls/body; JetBrains Mono + `tabular-nums` = data
  literals. Sizes come from the named scale in `web/tailwind.config.ts`
  (`micro`/`caption`/`label`/`body`/`title`/`display`/`display-lg`), not ad-hoc
  `text-[Npx]`.
- Radii: cards 10px (`.card`), controls 8px, chips 6px (`.chip`).

## Considered Options

- Technical console (Linear/Vercel-style cool neutrals, serif retired) —
  rejected: indistinguishable from every other dev tool.
- Keep vivid stock status colors — rejected: the raw-Tailwind sprinkle was the
  main source of the "template" look and of light-mode bugs (dark-tinted
  classes like `bg-red-950/40` rendered as dark blobs on paper).
