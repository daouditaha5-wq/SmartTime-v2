# SmartTime — Workforce Management SaaS

Scheduling, attendance, NFC/GPS clock-in, real-time notifications, analytics, and a
configurable workforce policies engine — for multi-location, multi-tenant teams.

**Status:** Production candidate. See `launch-checklist.md` for exact go/no-go
status and `known-limitations.md` for what's intentionally not finished yet.

---

## Quick start

<<<<<<< HEAD
This is a static site — no build step, no bundler. `npm install` completes
instantly (there are zero runtime dependencies to fetch); it's supported so CI/CD
pipelines that always run it don't fail.
=======
This is a static site — no build step, no bundler, no `npm install` required to run
it.
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305

```bash
git clone <this-repo>
cd smarttime
<<<<<<< HEAD
npm install     # completes immediately — nothing to fetch, see note above
npm start       # serves the site at http://localhost:3000
=======
# Open index.html in a browser, or serve the directory with any static file server:
npx serve .
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
```

Runs fully functional in **local-only mode** with zero configuration — every module
(scheduling, attendance, notifications, analytics, workforce policies, multi-tenant
<<<<<<< HEAD
admin, billing) works against `localStorage` with realistic seed data. No Supabase
or Stripe project is required to explore the product.

To connect a real Supabase backend (required before real company data is used — see
`security.md` and `authentication.md`) and Stripe (see `billing.md`), see
`deployment-guide.md`.

## npm scripts — every one, documented

| Script | What it does |
|---|---|
| `npm install` | Installs nothing (zero runtime dependencies) — supported so it never fails as a pipeline step. |
| `npm start` | Serves the project at `http://localhost:3000` via `npx serve` (fetched on demand, not a project dependency). Use this to preview the site exactly as a static host would serve it. |
| `npm run dev` | Same as `npm start`, with `--no-clipboard` (skips `serve`'s default clipboard-copy prompt) — the intended command for local development. |
| `npm test` | Runs the 53-test unit suite (`tests/*.test.js`) via Node's built-in test runner — zero test framework dependencies. See "Running the tests" below. |
=======
admin) works against `localStorage` with realistic seed data. No Supabase project is
required to explore the product.

To connect a real Supabase backend (required before real company data is used — see
`security.md` and `authentication.md`), see `deployment-guide.md`.
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305

## Running the tests

```bash
npm test
```

<<<<<<< HEAD
53 unit tests against the pure-logic modules (policy inheritance/validation,
geofence math, session management, permission mapping, subscription lifecycle,
onboarding wizard state). See `testing.md` for the
=======
34 unit tests against the pure-logic modules (policy inheritance/validation,
geofence math, session management, permission mapping). See `testing.md` for the
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
full manual QA plan covering workflows the unit suite doesn't reach.

## Project structure

```
.
├── index.html, login.html          Public pages (marketing + auth)
├── app.html                        Manager Dashboard
├── employee.html                   Employee Mobile App
├── organization.html               Company/Organization Admin
├── *.js                            Shared service modules (loaded via <script src>,
│                                    no bundler — see modules.md for the full map)
├── *.css                           Shared, self-scoped stylesheets per module
├── supabase_schema.sql             Complete database schema, RLS policies, seed data
├── tests/                          Unit tests (Node's built-in test runner)
├── .github/workflows/ci.yml        CI: tests + static-file integrity checks
├── .env.example, .env.production.example   Configuration reference
└── *.md                            Documentation — see below
```

## Documentation index

| Start here | For |
|---|---|
| `architecture.md` | How the whole system fits together |
| `modules.md` | What every file does and how they load |
| `database.md` | Schema reference |
| `api.md` | Public API of the Workforce Policies Engine's service files |
| `business-rules.md` | Configurable rules catalog |
| `authentication.md` | The auth system — flow, identity model, role mapping |
<<<<<<< HEAD
| `company-onboarding.md` | The Company Owner onboarding wizard |
| `billing.md` | Stripe integration architecture and deployment status |
| `subscriptions.md` | Subscription lifecycle state machine and plan gating |
| `platform-admin.md` | The Super Admin panel |
=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
| `security.md` | Full security audit — findings, fixes, residual risk |
| `known-limitations.md` | Everything intentionally not finished yet, in one place |
| `testing.md` | Manual QA plan across every workflow |
| `deployment.md`, `deployment-guide.md`, `production-architecture.md` | Hosting, environments, release process |
| `supabase-production-checklist.md` | Pre-launch Supabase configuration checklist |
| `backup-strategy.md`, `incident-response.md` | Operations |
| `launch-checklist.md` | Go/no-go status across technical, security, business, and support readiness |
| `CUSTOMER_READINESS_REVIEW.md` | An outside-in review — what would stop a real customer from buying |
| `roadmap.md` | What's next |

Module-specific deep dives: `NOTIFICATION_SYSTEM_ARCHITECTURE.md`,
`ANALYTICS_ARCHITECTURE.md`.

## What's not ready yet

Read `known-limitations.md` before demoing this to a real prospect. The two items
that matter most: **no payment processor is connected** (self-serve paid signup
isn't possible yet), and **plan tiers aren't feature-gated** (every account gets the
same product regardless of plan). Neither is a bug — both are documented, scoped,
pending decisions, not oversights.

## License

Proprietary — SmartTime / TD Technologie Inc. All rights reserved.
