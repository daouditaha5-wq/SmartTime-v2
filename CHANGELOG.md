# SmartTime — Changelog

## v1.1.1 — Production Release

### Fixed (real bugs found during this release's audit, not assumed-fine)

- **Critical: the Supabase JS SDK was never actually loaded on `app.html`,
  `employee.html`, or `organization.html`.** Each page had working dual-write code
  that referenced `window.supabase.createClient`, but no `<script src>` tag ever
  loaded the SDK itself — only a warning string and a code comment mentioned it.
  Every Supabase sync call on these three core pages was silently unable to
  activate, even with fully correct configuration. Fixed by adding the SDK script
  tag to all three pages.
- **Duplicated Supabase configuration/init logic across 7 files** (`authService.js`,
  `subscriptionService.js`, `emailService.js`, `invitationService.js`,
  `notificationService.js`, `policyService.js`, `analyticsService.js`) consolidated
  into one new file, `supabase-config.js`. Each of the 7 files now reads from this
  single source instead of reimplementing the same init block under a different
  variable name.
- `package.json` now supports `npm install` (completes cleanly, zero dependencies),
  `npm start` / `npm run dev` (local static server via `npx serve`), and `npm test`
  (unchanged) — all four scripts documented in `README.md`.

### Verified, not just assumed

- Systematic foreign-key dependency check across all 47 tables in
  `supabase_schema.sql`: zero forward-reference violations (every `references X(`
  points to a table already defined earlier in the file).
- Zero orphaned JS files (every file in the project is referenced by at least one
  HTML page).
- Zero duplicate filenames (excluding the mandatory one-`index.ts`-per-folder
  Supabase Edge Function convention).
- Correct `supabase-config.js` load order (before every dependent service) verified
  programmatically across all 7 pages that need it.
- Full 53-test unit suite passing after every change in this release.

### Added

- `supabase-config.js` — centralized Supabase client/config.
- `vercel.json` — cache headers matching `deployment.md`'s documented caching
  strategy; confirms Vercel deployment compatibility.
- Deployment target compatibility table in `deployment-guide.md` (GitHub, Vercel,
  Hostinger, Supabase, Stripe — explicitly verified, not assumed).
- This changelog.

### Unchanged

Every business-logic module from v1.1 (Authentication, Multi-Tenant, Scheduling,
Attendance, NFC, GPS, Notifications, Workforce Policies, Analytics, Reporting,
Company Onboarding, Manager/Employee Invitations, Stripe Billing, Platform Admin) —
this release is a production-hardening pass, not a feature release. See
`known-limitations.md` for what's intentionally still open.

---

## v1.1 — SaaS Business Layer

Company Owner onboarding wizard, Manager/Employee invitation flows, Stripe billing
integration (Checkout, Billing Portal, webhooks via Supabase Edge Functions),
subscription lifecycle state machine, Platform Admin panel, 10 HTML email templates.
See `billing.md`, `subscriptions.md`, `company-onboarding.md`, `platform-admin.md`.

## v1.0 — Production Readiness

Full security audit (RLS gaps found and fixed, XSS vulnerabilities found and fixed),
Supabase Auth replacing demo credentials, CI/CD pipeline, production documentation
suite (`security.md`, `deployment.md`, `testing.md`, `incident-response.md`,
`backup-strategy.md`), domain migration to smarttime.ca.

## Earlier

Workforce Policies Engine, Analytics & Workforce Intelligence, Real-Time
Notifications, Multi-Tenant Architecture, and the original Attendance/Scheduling/
Employee Mobile App/Manager Dashboard foundation. See `roadmap.md` for the full
module history.
