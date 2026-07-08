---
suite: Recorded Session
base_url: http://localhost:3001
tags: [recorded]
auth:
  loginUrl: http://localhost:3001/auth-login
  username: ${QA_USERNAME}
  password: ${QA_PASSWORD}
---

## Test: Recorded Flow
priority: medium

- Navigate to /main-dashboard
- Click: Fashion
- Screenshot: end-state
