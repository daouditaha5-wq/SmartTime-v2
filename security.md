# SmartTime — Security Audit (Production Readiness)

> This document reflects a real audit performed against the actual codebase and
> `supabase_schema.sql` in this repository — every finding below was located with a
> specific grep/query, not assumed. Fixes marked ✅ were applied in this pass and are
> verifiable in the current files. Findings marked 🔴 are unresolved and must be
> addressed before any real company or employee data touches this application.

---

## Executive summary

| | |
|---|---|
| **Critical issues found** | 5 |
| **Critical issues fixed this pass** | 4 |
| **Critical issues fixed in a later pass** | 1 — client-side-only authentication, see §2.1 (updated) and `authentication.md` |
| **Cross-tenant data leaks found & fixed** | 3 (all in Row Level Security policies) |
| **XSS vulnerabilities found & fixed** | 6 |

---

## 1. Supabase Security Audit

### 1.1 Row Level Security coverage

Verified systematically, not assumed: every one of the 33 tables in
`supabase_schema.sql` has `enable row level security` **and** at least one policy
attached (a table with RLS enabled but zero policies silently blocks all access,
which is a different, functional bug — checked for and found clean).

### 1.2 Real gaps found and fixed ✅

Three RLS policies had a genuine cross-tenant hole. All three are fixed in the current
`supabase_schema.sql`:

**🔴→✅ `holiday_locations` — the most severe finding.** The original policies read:
```sql
create policy holiday_loc_select on holiday_locations for select using (true);
create policy holiday_loc_write on holiday_locations for all using (true);
```
`using (true)` means *any authenticated user, from any company*, could read **and
write** every row — including linking another company's holidays to their own
locations, or deleting them. Fixed to scope through the parent `holiday_calendar`
row's own `company_id`, matching every other join table in the schema.

**🔴→✅ `notification_logs` insert policy.** Was `with check (true)` — any
authenticated user could insert a log row claiming to belong to any
`notification_id`, regardless of company. Fixed to require the referenced
notification actually belongs to the caller's company.

**🔴→✅ `policy_versions` select/insert policies.** Checked only that *some* policy
row existed with a matching id — not that it belonged to the caller's company. This
meant any authenticated user could read another company's workforce-policy version
history (a full audit trail of internal rule changes) by guessing or enumerating ids.
Fixed to join through `workforce_policies.company_id`.

**Why these three specifically:** all three were written to reference a parent row by
id (`exists (select 1 from parent where parent.id = child.parent_id)`) without also
checking that the parent's `company_id` was one of the caller's — checking
*existence* is not the same as checking *ownership*, and this is exactly the class of
bug that's easy to introduce when a table's isolation depends on a join rather than
having its own `company_id` column directly. See §3 (Multi-Tenant Checklist) for how
this was verified everywhere else.

### 1.3 Authentication rules (Supabase Auth helper functions)

`auth_company_ids()` and `auth_has_permission()` — the two functions every RLS policy
in this schema calls — were reviewed for correctness:
- `auth_company_ids()` returns only companies where `company_users.status = 'active'`
  for the current `auth.uid()`. Suspended memberships correctly lose access.
- `auth_has_permission()` checks the role-permission matrix first, then falls back to
  `platform_super_admin`/`company_owner` bypass. This bypass is intentional (owners
  need to act even if a permission matrix entry is somehow missing) but is a
  documented **trust boundary**: compromising a `company_owner` account bypasses
  granular permission checks entirely. This is standard for an owner role, not a bug,
  but worth naming explicitly.

### 1.4 Storage permissions

No Supabase Storage buckets are defined or used anywhere in this schema or codebase
— file/attachment upload (referenced as a "placeholder" in the Notification module's
announcement composer) has no backing storage yet, so there is nothing to audit here.
This is a known limitation, not a hidden gap — flagged in `known-limitations.md`'s
predecessor context.

---

## 2. Authentication Security

### 2.1 ✅ FIXED (in a later pass): client-side-only authentication

> **Update:** everything below this note described the state of the application at
> the time of the original security audit. A subsequent module replaced this
> entirely with real Supabase Auth. The original finding is preserved below for
> audit-trail completeness — see `authentication.md` for the current, correct state
> of the system, and the summary immediately after this note for what changed.

**What changed:** `login.html`'s hardcoded credential array and client-side password
comparison were removed entirely — not deprecated, not wrapped, removed. Every
sign-in/sign-up/sign-out/password-reset action now goes through `authService.js`,
which calls real Supabase Auth. If Supabase isn't configured, the login page fails
closed (shows a "not configured" notice, disables the forms) rather than falling
back to any form of fake authentication. Full detail in `authentication.md`.

---

**Original finding (historical):** `login.html` contained a hardcoded, plaintext
array of demo credentials:
```js
const ACCS=[
  {email:'admin@smarttime.ca',password:'admin123', ...},
  {email:'manager@smarttime.ca',password:'manager123', ...},
  {email:'employee@smarttime.ca',password:'emp123', ...},
];
```
Login was a client-side array lookup. There was no backend verifying credentials, no
password hashing, no server-issued session token — `st_session` was a plain
localStorage object the client wrote to itself. Anyone who viewed page source had
every demo password.

### 2.2 Session management

`st_session` includes an `expiresAt` timestamp (8h or 30d depending on "remember me"),
checked on every protected page load (`app.html`, `employee.html`,
`organization.html` all guard on this at the top of their script). This expiry check
is real and functional — it's the *issuing* of the session that isn't backed by a
real auth check (§2.1).

### 2.3 Password reset / email verification

Not implemented — there is no email-sending capability anywhere in this codebase
(the Notification module's email channel logs `queued_no_provider`, meaning no
provider is connected). Password reset and email verification both require a real
backend + email provider and are correctly out of scope for a "audit and document"
pass; flagged here for the same production checklist §2.1 already covers.

---

## 3. Multi-Tenant Security Checklist

Verified directly against `supabase_schema.sql`, one row per requirement:

| Requirement | Status | How verified |
|---|---|---|
| Every business table has `company_id` | ✅ | All 33 tables checked; only join tables (`holiday_locations`) lack it directly, and those are scoped through their parent — see §1.2 fix |
| `company_id` isolation enforced in RLS, not just present as a column | ✅ | Every table's select/write policy calls `auth_company_ids()` or a permission check scoped to a specific `company_id` |
| A manager cannot access another company's data | ✅ | `auth_company_ids()` only returns companies the authenticated user has an active `company_users` row for |
| Locations are properly isolated | ✅ | `locations`, `geofences` both scoped by `company_id`; `holiday_locations` fixed this pass (§1.2) |
| Roles are correctly enforced | ✅ | `auth_has_permission()` checks `role_permissions` per company — a Supervisor role (default `view_analytics: false`) cannot read Analytics tables even with a valid session |
| Employee cannot see another employee's private notifications | ✅ | `notifications` RLS requires both `company_id` match AND `recipient_email` match to the authenticated user's own row |
| Policy audit trail isolated per company | ✅ (fixed this pass) | `policy_versions` — see §1.2 |

---

## 4. Frontend Security Audit

### 4.1 XSS — found and fixed ✅ (6 instances)

Systematic audit: every file's `innerHTML` assignment count was compared against its
`esc()`-style escaping call count, then every free-text field (names, locations,
departments — anything a user or admin types into a form) was traced to its actual
render site to check if it went through escaping.

**`app.html` — 3 fixed:**
- Attendance Admin's "Active Now" table rendered `${e.name}` and
  `${e.location||e.department}` unescaped.
- The Scheduling "Unassigned Employees" panel rendered `${e.name}` unescaped.
- The Workforce Intelligence "Live Team Status" table rendered `${e.name}` unescaped.

**`employee.html` — 3 fixed, plus a missing utility:** this file had **17 `innerHTML`
assignments and zero escaping calls** — no `esc()` function existed in the file at
all. Added one (identical implementation to the one already used in `app.html` and
`organization.html`) and applied it at the three genuine risk points: today's-shift
card, next-shift card, and the weekly shift list — all three render admin-entered
`shift.location`/`shift.department` free text.

**Confirmed safe (false positives, no fix needed):** several other matches of the
same pattern (`${emp.name}` in `confirm()` dialogs and `toast()` calls,
`document.getElementById(...).textContent = ...` assignments) were checked and
confirmed safe — `confirm()` is a native browser dialog immune to HTML injection, and
`.textContent` never interprets its argument as HTML regardless of content. Listing
these explicitly here so the fix count above isn't mistaken for the total number of
`innerHTML`-adjacent matches found; it's the number of *actual* vulnerabilities.

### 4.2 Exposed secrets

Grepped every file for common secret patterns (`api[_-]?key`, `secret`, hardcoded
tokens). Findings:
- The demo login credentials (§2.1) — the one real finding, already documented.
- `window.SMARTTIME_SUPABASE_URL` / `SMARTTIME_SUPABASE_KEY` are read from `window.*`
  globals that every service file checks for, never hardcoded into any file. A real
  deployment sets these via a small inline `<script>` block injected at deploy time
  (see `deployment.md`) — the anon/public Supabase key is safe to expose client-side
  by design (that's what RLS is for); the **service role key must never appear in any
  client file**, and a grep for `service_role` across the entire codebase returns
  zero matches — confirmed clean.

### 4.3 Unsafe DOM manipulation / injection risks

Beyond the `innerHTML` XSS audit (§4.1), checked for `eval()`, `Function()`
constructor, and `document.write()` usage — zero matches across all HTML and JS
files. No dynamic script injection risks found.

### 4.4 Client-side permission checks

`canOrg()` (in `organization.html`) and role-based nav visibility (`app.html`) are
UI conveniences, not security boundaries — they hide buttons a user shouldn't click,
but the real enforcement is the Supabase RLS policies (§1, §3), which apply
regardless of what the client UI shows or hides. This is the correct security model
(never trust the client) and was verified to be the actual design, not an assumption.

---

## 5. Residual risks (accepted, documented, not fixed this pass)

| Risk | Why it wasn't fixed here |
|---|---|
| ~~Client-side-only auth~~ | **Fixed in a later pass** — see `authentication.md` |
| ~~No email verification / password reset~~ | **Fixed in the same pass** — real Supabase Auth email confirmation and password reset flows, see `authentication.md` |
| No rate limiting on login attempts | Supabase Auth applies its own default rate limiting server-side; a SmartTime-specific limit (e.g. per-IP lockout) has not been separately configured or reviewed |
| Sign-out is not yet wired into any page's UI | `AuthSvc.signOut()` is implemented and correct; no button currently calls it — see `authentication.md` §"Sign out" |
| No file/attachment storage security review | No storage feature exists yet to review |
| IP addresses are hashed, not geo-validated, in `security_events` | Deliberate data-minimization choice (see table comment in schema) — raw IP storage would need its own retention/privacy policy first |
| Two parallel permission-checking implementations (`organization.html`'s `canOrg()` and the new `permissionService.js`) | Documented seam, not consolidated — see `authentication.md` §"Known seam" |

None of these are silent — each is tracked here and in `known-limitations.md`'s
successor context, not discovered by a customer.
