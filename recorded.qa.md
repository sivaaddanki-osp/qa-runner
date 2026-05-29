---
suite: Recorded Session
base_url: https://www.google.com
tags: [recorded]
---

## Test: Recorded Flow
priority: medium

- Navigate to /
- Assert: search box is visible
- Fill search: Rockstar Games
- Press: Enter
- Assert: search results are visible
- Assert: results mention "Rockstar"
- Screenshot: end-state
