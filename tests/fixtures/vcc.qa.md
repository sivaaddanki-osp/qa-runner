---
suite: Generated Media
base_url: http://localhost:3001
tags: [smoke, regression]
devices: [desktop, mobile]
auth:
  username: ${QA_USERNAME}
  password: ${QA_PASSWORD}
  loginUrl: http://localhost:3001/auth-login
  validationUrl: http://localhost:3001/main-dashboard
---

## Test: View Uncategorized Media Grid
priority: critical
tags: [smoke]

- Navigate to /generated-media/generated-outfit
- Assert: Outfits navigation item or page content is visible
- Assert: Uncategorized Media tab is visible
- Assert: Media card grid is visible
- Screenshot: uncategorized-media-grid

## Test: Search and Filter Generated Media
priority: high
tags: [regression]

- Navigate to /generated-media/generated-outfit
- Click: Uncategorized Media
- Assert: Uncategorized Media tab content is visible
- Assert: Grid updates to show only matching results or empty state
- Screenshot: search-filter-result

## Test: Navigate to Campaign and View Campaign Details
priority: high
tags: [regression]

- Navigate to /generated-media/generated-outfit
- Click: [role="tab"]:has-text("Campaigns")
- Wait: 2000
- Assert: Campaigns tab content is visible
- Screenshot: campaigns-tab-view
