---
suite: Example — Playwright Docs
base_url: https://playwright.dev
tags: [smoke, example]
---

## Test: Homepage Load
priority: high
tags: [smoke]

- Navigate to /
- Assert: page title contains "Playwright"
- Assert: "Get started" link is visible
- Screenshot: homepage

## Test: Navigation Links
priority: medium

- Navigate to /
- Assert: "Docs" navigation item is visible
- Assert: "API" navigation item is visible
- Click: Docs
- Assert: URL contains /docs
- Screenshot: docs-page

## Test: Mobile Homepage
priority: medium
devices: [mobile]

- Navigate to /
- Assert: page title contains "Playwright"
- Assert: mobile menu icon is visible
- Screenshot: mobile-homepage

## Test: Accessibility
priority: high
tags: [a11y]

- Navigate to /
- Assert: page passes WCAG AA
- Screenshot: a11y-check
