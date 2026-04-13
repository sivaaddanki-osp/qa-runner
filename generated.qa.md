---
suite: Login Page Redirect
base_url: http://localhost:3001
---

## Test: Unauthenticated user is redirected to login page
priority: high

- Navigate to /
- Assert: current URL contains /auth-login
- Assert: Login heading or form is visible
- Screenshot: login-page-after-redirect

## Test: Login page renders expected fields
priority: high

- Navigate to /auth-login
- Assert: Email or Username input field is visible
- Assert: Password input field is visible
- Assert: Submit or Sign In button is visible
- Screenshot: login-form-fields

## Test: Accessing a protected route redirects to login
priority: medium

- Navigate to /dashboard
- Assert: current URL contains /auth-login
- Assert: Login form is visible
- Screenshot: protected-route-redirect

## Test: Login page does not redirect authenticated area without credentials
priority: medium

- Navigate to /auth-login
- Assert: current URL contains /auth-login
- Assert: Email or Username input field is visible
- Assert: Password input field is visible
- Screenshot: direct-login-page-access