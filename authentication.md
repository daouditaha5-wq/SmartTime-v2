# SmartTime — Authentication System

## What changed

`login.html` no longer contains a hardcoded credential array or any client-side
password comparison. Every sign-in, sign-up, sign-out, and password-reset action now
goes through `authService.js`, which calls real Supabase Auth
(`supabase.auth.signInWithPassword`, `.signUp`, `.signOut`,
`.resetPasswordForEmail`, `.updateUser`, `.resend`). If Supabase isn't configured,
authentication **fails closed** — the login page shows a clear "not configured"
notice and disables the forms — rather than falling back to any form of fake
success. This was a deliberate design decision: a silent fallback to fake auth would
recreate the exact vulnerability this module exists to remove (see `security.md`
§2.1, now updated to reflect this fix).

## Identity model

```
auth.users              (Supabase-managed — email, hashed password, email_confirmed_at)
    │
    │  1:1, auto-created by a database trigger on signup
    ▼
profiles                (NEW this module — id, email, full_name, avatar_url)
    │
    │  1:many, via company_users.user_id
    ▼
company_users            (pre-existing, from the Multi-Tenant module — this
    │                     IS the "organization_users" join table this
    │                     module's brief describes; not duplicated
    │                     under a second name)
    │  — company_id, org_role, status, location_ids
    ▼
companies                (pre-existing, Multi-Tenant module)
    │
    │  linked by email match (existing Multi-Tenant convention)
    ▼
employees                (pre-existing, Attendance/Scheduling module)
```

`roles`/`permissions` in the brief's own list map onto the pre-existing
`role_permissions` table (Multi-Tenant module) rather than new tables — see
§"Role model" below for why introducing a second, parallel permissions table would
have violated this module's own "no duplicated logic" instruction.

## Authentication flow

### Sign up (Company Owner registering a new company)

```
User fills the Create Account form (first/last name, email, password, company name)
        │
        ▼
AuthSvc.signUp({email, password, fullName})
        │
        ▼
Supabase creates the auth.users row → trigger auto-creates the profiles row
        │
        ├─ If email confirmation is OFF in the Supabase project settings:
        │  a session is returned immediately → UserSvc.createCompanyForNewOwner()
        │  runs right away → company + company_users(org_role='company_owner')
        │  created → session established → redirect to app.html with onboarding flag set
        │
        └─ If email confirmation is ON (the secure default, and what
           supabase-production-checklist.md recommends): no session yet.
           The "Check your email" panel is shown. Company creation is
           DEFERRED until the user's first real sign-in after clicking
           the verification link — see "First login after verification" below.
```

### First login after verification

This is the one genuinely new piece of logic this module adds beyond a
straightforward Supabase Auth wrapper: `handleLogin()` checks whether the
authenticated user has a `company_users` row yet. If not, and a company name was
staged in `sessionStorage` during signup, it creates the company at that point —
never before the account was actually verified. This avoids ever having an orphaned
company record tied to an unverified, possibly-never-completed signup.

### Sign in

```
AuthSvc.signInWithPassword({email, password})
        │
        ├─ error → generic "Invalid email or password" (no user enumeration —
        │          see security.md §2.1 and testing.md's specific test case for this)
        │          OR, if the specific error is "email not confirmed":
        │          a dedicated resend-verification prompt, not the generic error
        │
        └─ success → UserSvc.getProfile() + UserSvc.getMembership() in parallel
                → SessionManager.establishSession(session, profile, member, rememberMe)
                → writes st_session/st_user in the EXACT shape every existing
                  protected page already reads — app.html, employee.html, and
                  organization.html's auth guards are UNCHANGED by this module
                → PermissionSvc.landingPageFor(legacyRole) decides app.html vs employee.html
```

### Password reset

```
"Forgot password?" → AuthSvc.resetPasswordForEmail(email, redirectTo)
        │
        ▼
Always reports success to the UI, regardless of whether the email exists
(anti-enumeration — matches Supabase's own default behavior)
        │
        ▼
User clicks the emailed link → Supabase redirects back to login.html#recovery
with a recovery session already established
        │
        ▼
showRecoveryPasswordPrompt() → AuthSvc.updatePassword(newPassword)
```

### Sign out

Not yet wired into `app.html`/`employee.html`/`organization.html`'s existing UI —
those pages currently have no visible "Sign Out" button calling
`SessionManager.clearSession()` + `AuthSvc.signOut()`. This is a real, small gap:
the service layer (`AuthSvc.signOut()`) is complete and correct, but no button
currently calls it. Flagged explicitly rather than silently left unmentioned — see
`roadmap.md`.

## Role model

**The brief for this module specifies 5 roles** (Platform Admin, Company Owner,
Manager, Supervisor, Employee). **The pre-existing Multi-Tenant module ships 7**
(platform_super_admin, company_owner, hr_administrator, regional_manager,
store_manager, supervisor, employee). Rather than pick one and discard the other's
work, `permissionService.js` documents an explicit mapping between them
(`PermissionSvc.SIMPLIFIED_ROLE_MAP`):

| This module's 5-role brief | Multi-Tenant's 7-tier model |
|---|---|
| Platform Admin | `platform_super_admin` |
| Company Owner | `company_owner` |
| Manager | `hr_administrator`, `regional_manager`, `store_manager` (all three collapse to "Manager" in the simplified view) |
| Supervisor | `supervisor` |
| Employee | `employee` |

Action-level permissions (`PermissionSvc.can(orgRole, permissionKey, companyId)`)
read the existing `role_permissions` table — the same one
Organization Admin's Roles & Permissions page already manages. No second
permission-matrix table was created.

## Known seam: two permission-checking implementations

`organization.html` has its own internal `canOrg()` function, written before this
module existed, that reads the same underlying permission data directly.
`permissionService.js`'s `can()` function is the new, general-purpose equivalent for
this module's auth flow and any future page. **These are two implementations of
similar logic that were not consolidated in this pass** — doing so would mean
editing `organization.html`'s existing, working code, which this module's own rules
say not to do without that being the explicit point of the work. Documented here so
it's a known, tracked seam rather than a silently duplicated implementation nobody
flagged.

## Session compatibility

The single design decision that let this entire module ship without touching
`app.html`, `employee.html`, or `organization.html`'s existing auth-guard code:
`sessionManager.js` writes the **exact same** `st_session`/`st_user` localStorage
shape that `login.html`'s old demo-array code used to write. Every protected page's
guard —

```js
const s = JSON.parse(localStorage.getItem('st_session')||'null');
if (!s || Date.now() > s.expiresAt) location.href = 'login.html';
```

— never needed to know or care whether that data came from a hardcoded array match
or a real Supabase session. It still doesn't.

## Testing

15 new unit tests (`tests/permissionService.test.js`, `tests/sessionManager.test.js`)
cover role mapping, page-access rules, session establishment (including the exact
shape produced), expiry handling, and the fail-closed permission check when
<<<<<<< HEAD
Supabase isn't configured. Combined with the rest of the suite (53 total as of the
SaaS Business Layer module — `npm test`), coverage now also includes the
subscription lifecycle and onboarding wizard state pure logic (see `subscriptions.md`
and `company-onboarding.md`). What's **not** covered by automated tests: the actual
Supabase Auth API calls themselves (`signInWithPassword`, `signUp`, etc.) — these
require a live Supabase project to exercise meaningfully and are documented as
manual test cases in `testing.md` instead.

## Update: post-signup routing now goes through onboarding.html

`login.html`'s successful-signup redirect changed from `app.html` directly to
`onboarding.html` (both the immediate-session path and the
first-login-after-email-verification path) — see `company-onboarding.md` for the
full wizard this now routes into. This is the one change to `login.html` made by a
later module; everything else in this document is unchanged.
=======
Supabase isn't configured. Combined with the pre-existing 19, the full suite is
34/34 passing (`npm test`). What's **not** covered by automated tests: the actual
Supabase Auth API calls themselves (`signInWithPassword`, `signUp`, etc.) — these
require a live Supabase project to exercise meaningfully and are documented as
manual test cases in `testing.md` instead.
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
