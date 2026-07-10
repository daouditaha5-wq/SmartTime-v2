# SmartTime — Known Limitations

> This file was referenced by `security.md` and `incident-response.md` across
> earlier passes but never actually created — a gap caught during final project
> assembly verification. This is the canonical, consolidated list those references
> point to, pulling together limitations documented individually across
> `security.md`, `authentication.md`, `launch-checklist.md`, and
> `CUSTOMER_READINESS_REVIEW.md` so there's one place to check rather than five.

## Authentication & accounts

- **Sign-out clears the local session but doesn't revoke the server-side Supabase
  session.** `doLogout()` (`app.html`) and `logout()` (`employee.html`) remove
  `st_session`/`st_user` from localStorage but never call `AuthSvc.signOut()`. The
  refresh token remains valid until it naturally expires. `organization.html` has no
  sign-out control at all. See `CUSTOMER_READINESS_REVIEW.md` items #4–#5.
- **No rate limiting configured beyond Supabase Auth's own defaults** — not
  independently reviewed or tightened for SmartTime's specific threat model.
- **No bulk employee import** (CSV or otherwise) — employees are created one at a
  time. This is the single largest onboarding friction point for any customer above
  roughly 20 employees.

## Billing & commercial

- **No payment processor is connected.** The pricing page currently displays "Stripe
  payment integration coming soon" — self-serve paid conversion is not possible today.
- **No plan-tier feature gating exists.** Starter, Business, and Enterprise accounts
  currently receive an identical product. The pricing tiers are visual/informational
  only.
- **No visible subscription cancellation path.**
- **No Terms of Service or Privacy Policy pages exist.** The signup form's "I agree
  to the Terms of Service" checkbox links to `href="#"`.
- **No SLA document exists**, despite the Enterprise tier's marketing copy promising
  "SLA-backed uptime."

## Notifications & communication

- **Two separate notification surfaces exist in the Employee Mobile App**: the
  original static "Alerts" tab (from the initial Employee Mobile module) and the
  newer real-time bell (from the Notification module). Neither was consolidated into
  the other — see `NOTIFICATION_SYSTEM_ARCHITECTURE.md` §6 for why, and what
  consolidating them would require.
- **Real-time cross-device delivery requires a live Supabase project with Realtime
  enabled on the `notifications` table.** Without it, notifications still work but
  only via the cross-tab `storage` event transport (same browser only).
- **Push/email/SMS notification channels log as `queued_no_provider`** — the
  delivery pipeline and its data model are real and complete, but no actual push,
  email, or SMS provider is connected.

## Analytics & reporting

- **Two separate Analytics surfaces exist in the Manager Dashboard**: the original
  "Analytics" page (Manager Control System module) and the newer, deeper "Workforce
  Intelligence" page (Analytics module). Not consolidated — see
  `ANALYTICS_ARCHITECTURE.md` §2.
- **No load testing has been performed** against a real Supabase project (none is
  connected in this development environment). Performance at real scale is
  unverified, not assumed-fine.
- **PDF export opens a browser print dialog** rather than generating a binary PDF
  directly — a real, working, zero-dependency approach, but distinct from a
  headless/emailable PDF generation path, which does not exist.

## Permissions & access control

- **Two parallel permission-checking implementations exist**: `organization.html`'s
  original `canOrg()` function and the newer, general-purpose
  `permissionService.js`. Both read the same underlying `role_permissions` data but
  are separate code paths — a fix applied to one does not automatically apply to the
  other. See `authentication.md` §"Known seam."
- **The 5-role model this project's Authentication module specifies** (Platform
  Admin / Company Owner / Manager / Supervisor / Employee) **and the 7-tier model
  the Multi-Tenant module ships** (adding `hr_administrator`, splitting `manager`
  into `regional_manager`/`store_manager`) are reconciled via an explicit mapping in
  `permissionService.js`, not merged into a single model.

## Data & compliance

- **No employee-level data export/portability tool** — "can I get all my data if I
  leave" has no self-serve answer yet.
- **No cookie consent banner** on the public marketing site.
- **Accessibility (WCAG) compliance is unverified**, not confirmed either way, across
  the three newest modules (Notifications, Analytics, Workforce Policies). Older
  modules (Employee Mobile App, core Manager Dashboard) received an earlier UI
  consistency/accessibility pass; the newer ones have not been separately audited.
- **Holiday compliance profiles are a deliberately small starter set** (5 major
  holidays per country, 5 countries) — not a claim of full statutory accuracy,
  including observed-date-shifting rules or provincial/state-level holidays layered
  under national ones. See `holidayService.js`'s own header comment.

## Infrastructure

- **No file/attachment storage exists.** The Notification module's announcement
  composer has an explicitly-labeled placeholder for attachments; no Supabase
  Storage bucket has been created or configured.
- **No automated E2E test suite** (Playwright/Cypress) exists — only unit tests for
  pure-logic modules (34 tests, `npm test`). Manual QA plans for full workflows live
  in `testing.md`.
- **No content-hashed/versioned filenames** for shared JS/CSS files — aggressive CDN
  caching is unsafe until this exists (see `deployment-guide.md` §"Rollback
  process"), and cache-based rollback is manual re-upload, not automatic.
- **`security_events`/`system_logs` tables exist in the schema but have no live
  instrumentation writing to them** — no `window.onerror` handler or equivalent is
  wired into any host page yet.

## What this list is not

This is not a bug list — everything above is a documented, deliberate scope boundary
or a real gap identified through honest audit, not a defect discovered by accident.
Every item here has a corresponding "why" and, where relevant, a suggested fix in the
source document referenced next to it. Cross-check `roadmap.md` for what's planned
to close these gaps and in what order.
