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

## Test: Docs Search
priority: medium
tags: [search]

- Navigate to /
- Click: Docs
- Assert: search box is visible
- Click: search box
- Fill search input with: locator
- Press: Enter
- Assert: results mention "locator"
- Screenshot: docs-search-results

## Test: API Reference Navigation
priority: medium
depends_on: Navigation Links

- Navigate to /docs/intro
- Click: API
- Assert: URL contains /docs/api
- Assert: "Classes" heading is visible
- Screenshot: api-reference

## Test: External Links Open
priority: low
tags: [smoke]

- Navigate to /
- Scroll: footer
- Assert: GitHub link is visible
- Assert: Discord link is visible
- Screenshot: footer-links

## Test: Theme Toggle
priority: low
tags: [ui]

- Navigate to /
- Assert: theme toggle button is visible
- Click: Switch between dark and light mode
- Assert: page is in dark color scheme
- Screenshot: dark-mode
- Click: Switch between dark and light mode
- Assert: page is in light color scheme
- Screenshot: light-mode

## Test: Get Started Flow
priority: high
tags: [smoke, onboarding]

- Navigate to /
- Click: Get started
- Assert: URL contains /docs
- Assert: "Installation" heading is visible
- Scroll: bottom
- Assert: "Next" pagination link is visible
- Screenshot: get-started

## Test: Tablet Homepage
priority: low
devices: [tablet]

- Navigate to /
- Assert: page title contains "Playwright"
- Assert: hero heading is visible
- Screenshot: tablet-homepage

## Test: 404 Page
priority: low
tags: [error-handling]

- Navigate to /this-page-does-not-exist
- Assert: page shows "Page Not Found" or similar error message
- Assert: link back to home is visible
- Screenshot: not-found
