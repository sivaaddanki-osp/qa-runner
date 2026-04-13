---
suite: Generated Media
base_url: http://localhost:3001
tags: [smoke, regression]
devices: [desktop, mobile]
auth:
  username: ${QA_USERNAME}
  password: ${QA_PASSWORD}
  loginUrl: http://localhost:3001/login
---

## Test: Login
priority: critical
tags: [smoke, regression]

- Navigate to /auth-login
- Assert: Login form is visible
- Fill Email: ${QA_USERNAME}
- Fill Password: ${QA_PASSWORD}
- Press: Enter
- Wait: 3000
- Assert: Dashboard or main app content is visible
- Screenshot: post-login

## Test: View Uncategorized Media Grid
priority: critical
tags: [smoke]
depends_on: Login

- Navigate to /generated-media/generated-outfit
- Assert: Outfits navigation item or page content is visible
- Assert: Uncategorized Media tab is visible
- Assert: Media card grid is visible
- Screenshot: uncategorized-media-grid



## Test: Search and Filter Generated Media
priority: high
tags: [regression]
depends_on: Login

- Navigate to /generated-media/generated-outfit
- Click: Uncategorized Media
- Assert: Uncategorized Media tab content is visible
- Assert: Grid updates to show only matching results or empty state
- Screenshot: search-filter-result



## Test: Navigate to Campaign and View Campaign Details
priority: high
tags: [regression]
depends_on: Login

- Navigate to /generated-media/generated-outfit
- Click: [role="tab"]:has-text("Campaigns")
- Wait: 2000
- Assert: Campaigns tab content is visible
- Screenshot: campaigns-tab-view



---
suite: Recorded Session
base_url: http://localhost:3001
tags: [recorded]
---

## Test: Recorded Flow
priority: medium

- Navigate to /
- Navigate to /
- Navigate to /main-dashboard
- Navigate to /auth-logout
- Navigate to /auth-logout
- Navigate to /auth-logout
- Navigate to /auth-logout
- Navigate to /auth-login
- Navigate to /auth-login
- Navigate to /auth-login
- Navigate to /auth-login
- Click: Enter your email
- Click: Enter your email
- Fill Enter your email: REDACTED_EMAIL
- Click: Enter your password
- Fill Enter your password: REDACTED_PASSWORD
- Click: Sign in
- Navigate to /main-dashboard
- Click: Image Studio
- Navigate to /image-studio/furniture-studio
- Click: Stage a room
- Click: Stage a room
- Screenshot: end-state
- Assert: Stage a room is visible
