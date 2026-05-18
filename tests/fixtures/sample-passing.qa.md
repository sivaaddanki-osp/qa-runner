---
suite: Sample — Always Passing
base_url: https://example.com
tags: [smoke, sample]
---

## Test: Homepage Loads
priority: high
tags: [smoke]

- Navigate to /
- Assert: page title contains "Example"
- Screenshot: homepage

## Test: Heading Is Visible
priority: high

- Navigate to /
- Assert: "Example Domain" heading is visible
- Screenshot: heading

## Test: Body Paragraph Present
priority: medium

- Navigate to /
- Assert: page contains the text "illustrative examples"
- Screenshot: paragraph

## Test: More Information Link
priority: medium

- Navigate to /
- Assert: "More information..." link is visible
- Screenshot: link

## Test: Page Renders Without Errors
priority: low

- Navigate to /
- Assert: page contains the text "Example Domain"
- Assert: page contains the text "More information"
- Screenshot: end-state
