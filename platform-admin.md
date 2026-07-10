# SmartTime — Platform Admin

## Access control

`platform-admin.html` is reachable by URL to anyone, but renders nothing useful
without the `platform_super_admin` org role — `SuperAdminSvc._requirePlatformAdmin()`
checks this on load and replaces the entire page with an access-denied state if the
check fails. This is the same "fail closed, not open" discipline
`permissionService.js`'s `can()` function already established: the page doesn't
partially render sensitive data and then hide it with CSS, it refuses to compute the
data at all for an unauthorized caller.

**This is a client-side check.** The real, enforced boundary — same as every other
cross-tenant concern in this project — is Supabase RLS: `billing_events`'s select
policy (see `database.md`) independently requires `org_role = 'platform_super_admin'`
at the database level, so even a modified or bypassed client can't read
platform-wide billing events without the database also agreeing the caller is a
platform admin.

## What's on the dashboard

- **Total companies, MRR, ARR** — `SuperAdminSvc.getPlatformOverview()` computes MRR
  by summing every `active` subscription's monthly-equivalent price (yearly plans
  divided by 12), then ARR as MRR × 12. This is real arithmetic over real
  subscription records, not a placeholder number.
- **Active / Trial / Past Due / Cancelled counts** — direct tallies of
  `subscriptions.state` across every company.
- **Total employees / managers** — read from the same `st3_members` data every
  other module already uses, counted across all companies rather than one.
- **All Companies table** — every company with its current plan and lifecycle state.
- **System Health** — currently a static honesty note about connection mode
  (local-only vs. connected), not live metrics. See "Known limitation" below.

## Local-only mode caveat

In local-only mode (no Supabase configured — the default, zero-config state), "all
companies" means every company that exists in *this specific browser's*
localStorage. This is a faithful, narrow preview of the real cross-tenant view, not
a simulation with fake data — if you create three companies locally, all three
appear here, correctly aggregated. It becomes the real, complete platform view the
moment a live Supabase project with real customer data is connected — no code
changes required, since `SuperAdminSvc` already reads from the same keys the dual-write
layer already populates.

## Known limitation: System Health is not live

`security_events` and `system_logs` tables exist in the schema (added during the
Production Readiness module) and are designed to receive real error/security
telemetry, but — as already documented in `known-limitations.md` — nothing in the
application currently writes to them. The "System Health" panel on this page
reflects that honestly (a static note, not fabricated metrics) rather than
displaying numbers that would imply monitoring exists when it doesn't yet.

## What would make this genuinely production-grade

1. Wire the missing `window.onerror`/`unhandledrejection` instrumentation
   (`known-limitations.md`'s top infrastructure gap) so System Health has real data
   to show.
2. Add pagination to the All Companies table — it currently renders every company
   with no limit, which is fine for a new platform and will not be fine at scale.
3. Add a "Support Requests" surface — the brief for this module lists it, but no
   support-ticket system exists anywhere in SmartTime to source that data from; this
   is a real, separate feature gap, not something this page fakes.
4. Add audit logging for Platform Admin actions themselves — currently, being a
   platform admin grants read access to this dashboard but no actions are taken from
   it (no suspend/reactivate-a-company button exists yet), so there's nothing to
   audit yet. The moment such actions are added, they should log to `audit_logs`
   like every other privileged action in this project already does.
