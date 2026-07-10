# SmartTime — Incident Response Plan

## Severity levels

| Level | Definition | Example | Response target |
|---|---|---|---|
| **SEV1 — Critical** | Data breach, cross-tenant data leak, complete outage | A company can read another company's employee data | Immediate — all hands, public status update within 1 hour |
| **SEV2 — High** | Significant feature broken, security gap with no evidence of exploitation | Notifications not sending, an RLS policy gap discovered (like §1.2 in `security.md`) | Same business day |
| **SEV3 — Medium** | Degraded but usable | Analytics slow to load, minor UI bug | Within 3 business days |
| **SEV4 — Low** | Cosmetic, no functional impact | Spacing inconsistency | Next regular release |

## Detection

Given the current architecture has no live monitoring connected (see
`security.md` — `security_events`/`system_logs` tables exist in the schema but
require a live Supabase project + a real error-reporting hook to populate), incident
detection today is primarily **customer-reported**. The production checklist in
`deployment.md` should be extended, before real launch, with:
- A real uptime monitor (e.g., pinging `login.html` from an external service).
- The `system_logs` table actually receiving writes (requires wiring a
  `window.onerror`/`unhandledrejection` handler into each host page — not yet done;
  see `known-limitations.md` context).

## Response process (SEV1/SEV2)

1. **Acknowledge** — confirm the report, assign an owner.
2. **Contain** — for a suspected cross-tenant leak specifically: the fastest safe
   containment is `alter table <table> disable... ` is NOT the right move (that
   removes protection entirely); instead, immediately tighten the specific policy
   (e.g., change `using (true)` to a real scope, exactly as done in this audit pass
   for `holiday_locations`) and deploy the schema change. Supabase RLS changes take
   effect immediately with no application redeploy needed.
2. **Assess blast radius** — query `security_events`/`audit_logs`/`policy_audit_logs`
   for the affected table/time window (once those tables are actively populated in
   production — see "Detection" above).
3. **Communicate** — for SEV1, notify affected companies directly if any evidence of
   actual cross-tenant access (not just a theoretical gap) is found.
4. **Fix + verify** — apply the fix, then write a regression test (see `testing.md`)
   proving the specific gap is closed before closing the incident.
5. **Post-mortem** — a short written summary: what happened, how it was found, what
   the fix was, and what test now prevents regression. Add the finding to
   `security.md`'s audit history rather than deleting the record of it having existed.

## Specific playbooks

### Suspected cross-tenant data leak
1. Identify the exact table and policy involved.
2. Check `security.md` §1.2 and §3 first — this exact class of bug (existence-check
   instead of ownership-check in a joined RLS policy) was found and fixed three times
   in this audit; a new instance of the same pattern is the most likely cause.
3. Query directly: `select * from <table> where company_id != 'affected_company_id'`
   run AS the affected user's role (via Supabase's "Run as" / a service-role query
   simulating their JWT) to confirm what they can actually see.
4. Fix the policy, redeploy the schema change, re-run the query to confirm.

### Authentication compromise (once real auth is live)
Not yet applicable — see `security.md` §2.1. Once Supabase Auth is wired in, this
playbook should cover: forcing a password reset for the affected account, reviewing
`security_events` for `login_success`/`permission_denied` entries around the
suspected compromise window, and rotating the Supabase anon key if the compromise
involved the key itself (not just one user's credentials).

### Notification/email misfire (e.g., an announcement sent to the wrong audience)
1. Check `NotifSvc.listAnnouncements(companyId)` for the announcement's recorded
   `audience` object — this tells you exactly who it was *supposed* to reach.
2. Cross-reference against `resolveAudience()`'s actual output at send time (logged
   implicitly via the notification rows it created — every fanned-out notification
   has `meta.announcementId` pointing back to the source).
3. If the audience was wrong due to a bug (not user error in composing it), this is a
   SEV2: fix `resolveAudience()`, add a test case for the specific audience type that
   failed.

## Who to contact

This is a template section — fill in real contacts before production launch:
- On-call engineer: _[fill in]_
- Security escalation: _[fill in]_
- Customer communication owner: _[fill in]_
