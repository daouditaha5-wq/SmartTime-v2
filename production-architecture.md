# SmartTime — Production Architecture

**Target domain:** `https://smarttime.ca`

## 1. Architecture overview

```
                              ┌─────────────────────────┐
                              │   smarttime.ca (CDN)     │
                              │   Static hosting          │
                              │   index.html / login.html │
                              │   app.html / employee.html│
                              │   organization.html       │
                              │   + all shared *.js/*.css │
                              └────────────┬─────────────┘
                                           │ HTTPS
                                           ▼
                              ┌─────────────────────────┐
                              │   Supabase (production)  │
                              │   ─ Postgres + RLS       │
                              │   ─ Supabase Auth         │
                              │   ─ Realtime               │
                              │   ─ (Storage — not yet     │
                              │      used by any module)   │
                              └─────────────────────────┘
```

There is no application server in this architecture. Every "backend" concern
(authorization, data isolation, business logic that must not be trusted to the
client) is enforced by Postgres Row Level Security policies, not by a Node/Express
API layer — because none exists, and none is required for what SmartTime does today.
This is a deliberate architectural property carried through every module built so
far, not a gap: the multi-tenant RLS policies audited in `security.md` are the real
authorization boundary.

## 2. Frontend hosting

Static files, zero build step, zero server-side rendering. Any static host works —
see `deployment-guide.md` for host-specific instructions. Recommended for
`smarttime.ca` specifically: a CDN-backed static host (Netlify, Vercel, or
CloudFront+S3) for edge caching and automatic HTTPS.

**Files that must ship together** (interdependent via `<script src>`, no bundler):
`index.html`, `login.html`, `app.html`, `employee.html`, `organization.html`, and
every `*.js`/`*.css` file in the repository root. `SmartTime.html` and `preview.html`
are legacy/superseded (see `modules.md`) and do not need to be deployed to
production, though leaving them present is harmless.

## 3. Backend requirements

None beyond Supabase itself. No Node server, no Express API, no serverless functions
are required for the application to function as built. (A future payroll or
AI-assistant module — see `roadmap.md` — may introduce a genuine need for serverless
functions, e.g. a Supabase Edge Function for the automation engine's scheduled
sweeps currently running client-side; that is out of scope for this launch.)

## 4. Database

Supabase Postgres, schema defined in `supabase_schema.sql` — 33 tables across 11
modules (Multi-Tenant, Notifications, Analytics, Workforce Policies, plus core
Attendance/Scheduling tables retrofitted with `company_id`), all with RLS enabled
and audited (`security.md`). Apply the schema via the Supabase SQL Editor or
`supabase db push` before any other production step.

## 5. Authentication

**Not yet production-ready** — see `security.md` §2.1, restated here because it's
the single architectural gap that matters most for this launch. The application
currently authenticates via a hardcoded client-side array in `login.html`. Before
`smarttime.ca` can accept real company signups, this must be replaced with Supabase
Auth (email/password and/or magic link). The rest of the schema already anticipates
this: `company_users.user_id references auth.users(id)`, and every RLS policy keys
off `auth.uid()`. This is the top item in `launch-checklist.md`.

## 6. Storage

No file storage is used by any shipped module. The Notification module's
announcement composer has an explicitly-labeled "attachment placeholder" with no
backing storage. If launch requirements include real file attachments, a Supabase
Storage bucket with its own access policies would need to be designed — not present
today, and not fabricated here.

## 7. APIs

No custom REST/GraphQL API exists or is needed — the client talks directly to
Supabase's auto-generated REST/Realtime APIs (via `supabase-js`), gated by RLS. This
keeps the architecture simple but means **RLS policies are the entire API security
surface** — there is no second layer of server-side validation behind them. This
raises the stakes of the RLS audit in `security.md` accordingly; it was treated with
that weight.

## 8. Domain configuration

- Primary: `https://smarttime.ca` → static hosting root (`index.html`).
- Recommended subdomain convention if the marketing site and app are ever split:
  `app.smarttime.ca` for the authenticated application, `smarttime.ca` for marketing
  — matches the placeholder URL already shown in `index.html`'s hero mockup
  (`app.smarttime.ca/dashboard`). Not required for launch; a single domain serving
  all pages (`smarttime.ca/app.html`, etc.) works identically.
- DNS: A/AAAA or CNAME records per the chosen host's instructions — no
  SmartTime-specific DNS requirements beyond standard static-site hosting.

## 9. SSL

HTTPS enforced, no plaintext HTTP. Any modern static host provisions this
automatically (Let's Encrypt via Netlify/Vercel, or ACM via CloudFront). Add
`Strict-Transport-Security` once HTTPS is confirmed working end-to-end on the real
domain.

## 10. Environment variables

See `.env.example` and `.env.production.example`. Because this is a static site with
no build-time variable substitution, these files document the *values needed*, not a
build-time injection mechanism — actual injection happens via a small inline
`<script>` block per `deployment-guide.md`'s instructions.

## 11. Monitoring

`security_events` and `system_logs` tables exist in the schema (added during the
security audit pass) but have no live instrumentation writing to them yet — no
`window.onerror` handler, no Supabase Realtime alerting configured. This is the
top open item in the Monitoring section of `launch-checklist.md`. Until that's
wired, monitoring for the first production deployment is limited to whatever the
hosting provider offers natively (uptime pings, CDN error rates) plus Supabase's own
dashboard (query performance, connection counts, auth events).

## 12. Backup strategy

See `backup-strategy.md` — Supabase's built-in PITR/daily backups, not yet exercised
against a real production project because none has been connected in this
environment. A restore drill is a launch-checklist item, not a "done" item.
