# Design Directions

Six named personalities. Each is a complete recipe: palette logic, typography, shape,
motion, signature element, and when to pick it. Adapt hues to the user's accent anchor —
the *logic* (temperature rules, contrast structure) is what defines the direction.

---

## 1. Editorial Instrument

Typeset lab report wrapping technical data surfaces. Distinctive without being loud.

- **Palette**: creamy paper background (`~rgb(249 247 243)`), white cards, every neutral
  tinted toward the accent's hue (plum-grey ink `~#211e26` for a violet accent). Status:
  viridian / carmine / ochre — print-like, not neon. Dark mode: accent-warmed graphite.
- **Type**: serif display face (Fraunces, Newsreader, Source Serif) for titles, section
  headers, AND large stat numerals; Inter/Geist for UI; JetBrains Mono + `tabular-nums`
  for data literals.
- **Shape**: hairline borders carry structure; shadows only on floating layers; radii
  10/8/6 (cards/controls/chips). Content-heavy pages "unbox": sections separated by
  serif header + hairline rule instead of cards.
- **Motion**: restrained — fades, small slides, count-up numerals, premium easing
  `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- **Signature**: serif stat numerals + ruled section headers.
- **Pick when**: data/dev tools, analytics, QA/observability, anything wanting "crafted
  and serious" without coldness.

## 2. Technical Console

Linear/Vercel lineage but with its own voice: precision as aesthetic.

- **Palette**: cool near-black surfaces (`~rgb(10 11 14)`) dark-first; one electric
  accent (cyan, lime, signal-orange); light mode = cool porcelain, not pure white.
  Neutrals tinted toward the accent (cold steel for cyan, etc.).
- **Type**: mono-forward — mono for labels, ids, nav badges, even buttons; a tight
  grotesk (Inter Tight, Geist) for body. No serif. Uppercase micro-labels with wide
  tracking.
- **Shape**: 4–6px radii, visible 1px borders, zero decorative shadows, dense rows
  (32–36px), keyboard-first affordances (visible `⌘K`, focus rings).
- **Motion**: instant (<150ms), no bounces; progress and state changes animate, chrome
  doesn't.
- **Signature**: mono uppercase section labels + electric accent used ONLY for live/active
  state (never decoration).
- **Pick when**: infra, CI/CD, terminals-adjacent products, power-user tools.

## 3. Soft Neo-Brutalist

Confident, graphic, slightly playful — flat color and weight instead of gradients.

- **Palette**: warm off-white canvas; 2–3 bold flat fills (e.g. butter yellow, cobalt,
  coral) on white cards; ink-black text and borders. Dark mode: charcoal canvas, same
  bold fills slightly desaturated.
- **Type**: heavy grotesk display (Space Grotesk, Bricolage) at large sizes; generous
  weight contrast (700 headings / 400 body); roomy line-height.
- **Shape**: 2px solid borders, 8–12px radii, hard offset shadows (`4px 4px 0`) on
  interactive cards that compress on press (`translate(2px,2px)` + shadow shrink).
- **Motion**: snappy presses, sticker-like pop-ins (`scale 0.9→1`).
- **Signature**: offset-shadow cards that physically press.
- **Pick when**: marketing-adjacent SaaS, creator tools, products that want personality
  and approachability without childishness.

## 4. Warm Enterprise

Calm, trustworthy, long-session comfortable — premium without flash.

- **Palette**: sand/linen background (`~rgb(247 245 240)`), warm taupe-tinted neutrals,
  one muted confident accent (forest, burgundy, navy, clay). Status colors desaturated
  two notches from defaults. Dark mode: warm espresso, never blue-black.
- **Type**: humanist sans (Inter at 14px base, or Public Sans); optional serif ONLY for
  the wordmark/page title; comfortable 1.6 line-height; nothing below 12px.
- **Shape**: 12px radii, soft single-layer shadows (`0 1px 3px`), generous padding
  (cards p-6), clear visual hierarchy over density.
- **Motion**: gentle 200–250ms fades/slides; skeletons over spinners.
- **Signature**: warmth — tinted neutrals + muted accent reading as "established".
- **Pick when**: CRM, HR, finance, healthcare, ops — buyers who equate calm with trust.

## 5. Luxe Dark

Premium, high-contrast, jewelry-grade detail. Dark is the brand, not a mode.

- **Palette**: true near-black (`~rgb(8 8 10)`) with layered charcoal surfaces; one
  metallic-leaning accent (champagne gold, platinum, emerald); thin 1px borders at
  ~12% white; light mode exists but is the secondary citizen (warm gallery white).
- **Type**: high-contrast pairing — elegant display (Canela-like: Fraunces 9pt opsz,
  or Playfair) over a neutral grotesk; large display sizes with tight tracking;
  letterspaced small-caps labels.
- **Shape**: 8px radii, hairlines + subtle inner glows instead of drop shadows;
  occasional glass (backdrop-blur) for overlays only.
- **Motion**: slow luxe reveals (400ms fades, masked text reveals); shimmer on loading.
- **Signature**: metallic accent hairlines + display-type hero numbers.
- **Pick when**: fintech, premium B2B, exclusive/invite products, anything price-anchored
  high.

## 6. Playful Gradient

Energetic consumer-grade polish for SaaS that demos to everyone.

- **Palette**: white/very-light canvas; one 2-stop gradient (e.g. indigo→fuchsia) used
  for primary actions, active states, and one hero surface — neutrals tinted toward the
  gradient's midpoint; friendly rounded status colors. Dark mode: deep indigo-black with
  the gradient glowing.
- **Type**: rounded-feeling sans (Plus Jakarta, DM Sans) with chunky semibold headings;
  base 14px.
- **Shape**: 14–16px radii, pill buttons, soft colored shadows tinted by the gradient
  (`0 8px 24px -8px accent/25%`).
- **Motion**: springy (slight overshoot), hover lifts, gradient subtly animating on
  primary CTAs; cap it — one moving gradient per viewport.
- **Signature**: the gradient as a system (CTA, focus ring, selection, chart series).
- **Pick when**: prosumer tools, collaboration apps, onboarding-heavy products.

---

## Choosing for the user

| Domain | First offer | Second offer |
|---|---|---|
| Dev/data/QA/observability | Editorial Instrument | Technical Console |
| Infra/CI/terminal-adjacent | Technical Console | Editorial Instrument |
| CRM/HR/finance/ops | Warm Enterprise | Luxe Dark |
| Premium fintech/B2B | Luxe Dark | Warm Enterprise |
| Creator/marketing tools | Soft Neo-Brutalist | Playful Gradient |
| Collaboration/prosumer | Playful Gradient | Soft Neo-Brutalist |

Always present the recommendation with one sentence on *why it fits this product*, and
one alternative.
