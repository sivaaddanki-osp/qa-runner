# The UI uses a "warm enterprise, instrument-tempered" design language

Supersedes ADR-0002. The product brief shifted to "high trust factor and robust look",
so the design language moved from editorial-instrument to **warm enterprise,
instrument-tempered**: warm linen canvas with navy-ink text (the classic trust pairing),
a deep ink-blue accent (`#1e3a8a` light / cornflower-indigo dark), taupe mid-tones, and
shadow-first surfaces (12px radii, soft single-layer shadows, quiet borders) — while
test-result surfaces stay dense, mono and compact. Fonts: **Public Sans** (UI),
**Source Serif 4** (display + stat numerals), **IBM Plex Mono** (data). The signature
element is the **letterhead keyline** — a 2px accent rule across the top of primary
cards (`.card-key`), echoing the rule on bank documents. The static HTML report shares
the same palette via CSS variables with `prefers-color-scheme` dark support.

Carried over from ADR-0002 (still binding):

- Status/accent colors come ONLY from the semantic tokens in
  `web/src/app/globals.css`; status hues remain the print-like set — viridian (pass),
  carmine (fail), ochre (warn). No raw Tailwind palette classes for stateful UI.
- Strict type roles (display / UI / mono+`tabular-nums`) and the named size scale in
  `web/tailwind.config.ts` — chrome reads at `body` (14px), data surfaces at
  `caption`/`label`.
- Both themes are equal citizens, derived with the same temperature logic (neutrals
  tinted toward the accent) — dark is never numerically inverted light.

## Considered Options

- Technical Console (cool graphite, mono-forward) — rejected: robust but cold; the
  brief asked for trust, which the navy-on-linen pairing signals more strongly.
- Luxe Dark — rejected: dark-first conflicts with long light-environment QA review
  sessions and the equal-themes requirement.
