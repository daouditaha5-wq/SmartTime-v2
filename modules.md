# SmartTime — Module Map

> New document (see note in `architecture.md`).

## Host pages (the actual apps a person opens)

| File | Who uses it | Depends on |
|---|---|---|
| `index.html` | Public (marketing) | — |
| `login.html` | Public (auth) | — |
| `employee.html` | Employees | `notificationService.js`, `notification-ui.js/css` (bell only — see note below) |
| `app.html` | Managers / Owners | Every shared service file listed below |
| `organization.html` | Company Owners / Platform Admin | `notificationService.js`, `notification-ui.*` |

**Note on `employee.html`:** the Workforce Policies Engine does **not** integrate
into the Employee Mobile App. That module's own brief explicitly forbids modifying
its architecture, and unlike the Notification bell (a self-contained additive mount
point), wiring policy-driven late/overtime calculations into `employee.html`'s
existing `computePunchStatus()` would mean editing logic inside an existing function.
That boundary is intentional — see `business-rules.md` §"Integration status" for what
this means in practice.

## Shared service files (loaded via `<script src>`, no bundler)

### Workforce Policies Engine (this module)

| File | Public global | Responsibility |
|---|---|---|
| `policyInheritance.js` | `PolicyInheritance` | Pure 4-level deep-merge algorithm. No storage, no DOM. |
| `policyValidator.js` | `PolicyValidator` | Conflict/impossible-config detection before save. |
| `policyService.js` | `PolicyService` | Storage, versioning, audit log, platform defaults. |
| `policyEngine.js` | `PolicyEngine` | **The public facade.** Everything else should call this, not the three files above directly. |
| `holidayService.js` | `HolidayService` | Holiday calendar CRUD + country compliance profiles (CA/US/FR/GB/AU/Custom). |
| `geofenceService.js` | `GeofenceService` | Per-location geofence CRUD + centralized GPS distance validation. |
| `rulesEngine.js` | `RulesEngine` | Attendance-facing decisions (late/early/overtime/breaks) built on `PolicyEngine`. |
| `policyUI.js` + `policy-ui.css` | `PolicyUI` | The Workforce Policy Center admin interface, mounted in `app.html`. |

<<<<<<< HEAD
### Cross-cutting (v1.1.1)

| File | Public global | Responsibility |
|---|---|---|
| `supabase-config.js` | `SupabaseConfig` | **Load first, always.** The single Supabase client/config source — replaces 7 previously-duplicated per-file init blocks (authService.js, subscriptionService.js, emailService.js, invitationService.js, notificationService.js, policyService.js, analyticsService.js all now read from this instead of reimplementing their own). |

=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
### Prior modules (untouched by this one, listed for completeness)

| File | Public global | Module |
|---|---|---|
| `notificationService.js`, `eventManager.js`, `realtimeService.js`, `notification-ui.js/css` | `NotifSvc`, `EventMgr`, `RealtimeSvc`, `NotifUI` | Real-Time Notifications |
| `analyticsService.js`, `analyticsDashboard.js`, `reportsService.js`, `insightEngine.js`, `analytics-ui.css` | `AnalyticsSvc`, `AnalyticsDashboard`, `ReportsSvc`, `InsightEngine` | Analytics & Workforce Intelligence |
| (inline in `organization.html`) | `ODB`, `PolicyEngine`-unrelated org-level `canOrg()` | Multi-Tenant / RBAC |

<<<<<<< HEAD
### SaaS Business Layer (Company Onboarding, Billing, Platform Admin)

| File | Public global | Responsibility |
|---|---|---|
| `subscriptionService.js` | `SubscriptionSvc` | Plan catalog, lifecycle state machine, usage limits/feature gating |
| `stripeService.js` | `StripeSvc` | Client-side Stripe.js wrapper — publishable key only, calls Edge Functions for anything requiring the secret key |
| `emailService.js` | `EmailSvc` | 10 real HTML email templates + queue (`email_queue`) — sending itself is dormant, same honest limitation as every notification channel |
| `onboardingService.js` | `OnboardingSvc` | Wizard state, real autosave/resume, per-step validation |
| `invitationService.js` | `InvitationSvc` | Reuses `organization.html`'s existing `st3_invites`/`invitations` data — lets `app.html` invite employees without duplicating the invite wizard |
| `superAdminService.js` | `SuperAdminSvc` | Platform-wide (cross-tenant) queries for `platform-admin.html`, fail-closed if the caller isn't `platform_super_admin` |
| `onboarding.html` | — | The Company Owner onboarding wizard |
| `billing.html` | — | Subscription/billing dashboard |
| `platform-admin.html` | — | Super Admin panel |
| `supabase/functions/create-checkout-session/index.ts` | — | Edge Function — creates a real Stripe Checkout Session (secret key) |
| `supabase/functions/create-portal-session/index.ts` | — | Edge Function — opens Stripe's Billing Portal (secret key) |
| `supabase/functions/stripe-webhook/index.ts` | — | Edge Function — the only writer of payment-related subscription state (secret key) |

## Load order requirements

**`supabase-config.js` must load first, before every service file, on every page.**
This is now the one hard, universal load-order rule in the project (added in the
v1.1.1 release when Supabase configuration was centralized — see
"Fixed in v1.1.1" below). The correct order on every page: the Supabase JS SDK
(CDN) → `supabase-config.js` → every other service file, in any order.

Beyond that rule, most shared files have no top-level cross-file calls (everything
happens inside functions, called after all scripts have loaded), so load order
mostly doesn't matter. The one other documented exception: `analyticsService.js`
must load before `reportsService.js` (the latter reads `AnalyticsSvc.AK` at top
level). The Workforce Policies files have **no such constraint** — `policyUI.js`
can load before or after `policyEngine.js` with no issue, since `PolicyUI.mount()`
is only ever called from `app.html`'s `DOMContentLoaded` handler, long after every
script tag has run.

### Fixed in v1.1.1: the Supabase SDK was never actually loaded on the three core pages

Found during the v1.1.1 production audit, not assumed fine: `app.html`,
`employee.html`, and `organization.html` each contained substantial Supabase
dual-write code (referencing `window.supabase.createClient`) but **never actually
included the Supabase JS SDK via a `<script src>` tag** — only a warning-message
string and a code comment mentioned it. This meant every dual-write call across
those three pages was silently unable to activate, even with fully correct
`SMARTTIME_SUPABASE_URL`/`KEY` configuration — `typeof window.supabase` was always
`'undefined'` on those pages specifically. Fixed by adding the CDN script tag (and
the new centralized `supabase-config.js`) to all three, verified by checking
`typeof window.supabase` is real and non-undefined once the SDK tag is present —
not just assumed correct because the code "looked right."
=======
## Load order requirements

Most shared files have no top-level cross-file calls (everything happens inside
functions, called after all scripts have loaded), so load order mostly doesn't
matter. The one documented exception from a prior module: `analyticsService.js` must
load before `reportsService.js` (the latter reads `AnalyticsSvc.AK` at top level). The
Workforce Policies files have **no such constraint** — `policyUI.js` can load before
or after `policyEngine.js` with no issue, since `PolicyUI.mount()` is only ever called
from `app.html`'s `DOMContentLoaded` handler, long after every script tag has run.
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305

## Where each Workforce Policies file is mounted

`app.html` — one new sidebar item ("📐 Workforce Policies"), lazy-mounted into
`<div id="policies-mount">` on first visit via `renderPolicies()`, calling
`PolicyUI.mount({containerEl, companyId, authorEmail})`. Nothing else in `app.html`
was restructured; the only other change is two hardcoded constants
(`ANOMALY_OPEN_SESSION_HOURS`, `ANOMALY_GPS_DISTANCE_M` in the pre-existing Attendance
Admin anomaly detector) becoming policy-aware functions with the original hardcoded
values kept as fallbacks — see `business-rules.md` for exactly what that means.
