# SmartTime — Testing Strategy & QA Plan

## Current automated coverage (honest baseline)

There is no automated test suite committed to this repository as of this pass. The
codebase is vanilla HTML/CSS/JS with no build step, which means standard browser-
based test runners (Jest+jsdom, Playwright, Cypress) are the correct tools but
require adding `npm`/`package.json` — a real, valuable, but separate piece of work
from this audit pass (introducing a test *framework* is closer to a tooling decision
than a "fix what's broken" audit action). What this document provides instead: a
complete manual QA plan covering every workflow the brief asks for, organized so it
can be directly converted into Playwright/Cypress test cases later with minimal
translation — each test below is already written as a concrete given/when/then.

## How to add real automated coverage next (recommended, not done here)

```
npm init -y
npm install -D playwright @playwright/test
npx playwright install
```
Then each section below becomes a `test('...', async ({page}) => {...})` block.
Because every interactive element in the newer modules (Notifications, Analytics,
Workforce Policies, Organization Admin) uses `data-action` attributes rather than
inline `onclick`, Playwright selectors can target `[data-action="save-shift"]` etc.
directly and reliably — this was a deliberate side-benefit of the event-delegation
pattern those modules already use.

---

## 1. Authentication

> **Updated**: the demo credential array this section originally tested against no
> longer exists — see `authentication.md`. Every test below requires a real
> (staging, not production) Supabase project configured per
> `supabase-production-checklist.md`. 8 of these are now also covered by automated
> unit tests (`tests/sessionManager.test.js`, `tests/permissionService.test.js`) for
> the pure-logic pieces (session shape, expiry, role mapping) — noted per row.

| Test | Steps | Expected | Automated? |
|---|---|---|---|
| Positive: sign up | Fill the Create Account form with a real (test) email | If email confirmation is off: immediate session + company created + redirect to `app.html`. If on (recommended): "Check your email" panel shown | Manual only — needs live Supabase |
| Positive: email verification | Click the verification link from the signup email | Redirected back to `login.html`, can now sign in | Manual only |
| Positive: first login after verification | Sign in for the first time post-verification | Company is created at this point (not at signup) — see `authentication.md` §"First login after verification" | Manual only |
| Positive: sign in | Enter valid, verified credentials | Redirects to `app.html` or `employee.html` per role, session written | Manual only |
| Positive: employee login routing | Sign in as an account whose `company_users.org_role` is `employee` | Redirects to `employee.html`, not `app.html` | ✅ `permissionService.test.js` (landingPageFor) |
| Negative: wrong password | Enter valid email, wrong password | Generic "Invalid email or password", password field cleared, no redirect | Manual only |
| Negative: unknown email | Enter an email with no account | Same generic error as wrong password — no user enumeration | Manual only |
| Negative: unverified email | Sign in before clicking the verification link | Dedicated "please verify" message with a working resend button, not the generic invalid-credentials error | Manual only |
| Password reset request | "Forgot password?" → submit a real email | Always shows the same "check your inbox" message regardless of whether the email exists | Manual only |
| Password reset completion | Click the reset link, enter a new password | Password updated, can sign in with the new one | Manual only |
| Session expiry | Manually set `st_session.expiresAt` to a past timestamp, reload `app.html` | Redirected to `login.html` | ✅ `sessionManager.test.js` (isAuthenticated with expired session) |
| Session shape compatibility | Establish a session, inspect `st_session`/`st_user` in localStorage | Exact same shape the old demo-array code used to write — every existing page's guard still works unmodified | ✅ `sessionManager.test.js` (establishSession shape) |
| Remember-me duration | Sign in with vs. without "Remember me" checked | ~30 day vs ~8 hour expiry respectively | ✅ `sessionManager.test.js` (remember-me expiry comparison) |
| Role mapping | Sign in with each of the 7 org roles (via test accounts at each tier) | Each correctly maps to the legacy admin/manager/employee tier per `authentication.md`'s mapping table | ✅ `permissionService.test.js` (simplifiedRole covers all 7) |
| Fail-closed with no Supabase configured | Load `login.html` with `SMARTTIME_SUPABASE_URL` unset | Forms disabled, clear "not configured" notice shown — never a fake successful login | Manual only (requires testing the actual page, not just the service layer) |
| Fail-closed permission check | Call `PermissionSvc.can()` for a non-owner role with no Supabase configured | Returns `false`, never silently allows | ✅ `permissionService.test.js` (can: non-owner fails closed) |

## 2. Employee Management (Multi-Tenant module)

| Test | Steps | Expected |
|---|---|---|
| Positive: create employee | Organization Admin → Team & Invitations → Invite → fill wizard → send | Invitation appears in pending list with correct role/location |
| Positive: accept invite | Team & Invitations → pending invite → Simulate Accept → set password | New member appears in Workspace Members, invite marked accepted |
| Negative: invite existing member | Invite an email already in `company_users` for this company | Wizard blocks with "already a member" error at step 1 |
| Negative: expired invite | Manually set an invite's `expiresAt` to the past | Shown as "Expired" in the pending list, Simulate Accept still works (demo-only leniency — flag as a gap: production should block accepting an expired invite) |
| Permission test | Log in as a role with `invite_users: false` (e.g. Supervisor) | Invite button / actions should be hidden or rejected — **verify this is actually enforced**, not just hidden (see `security.md` §4.4 on client vs server enforcement) |

## 3. Company Creation (Multi-Tenant)

| Test | Steps | Expected |
|---|---|---|
| Positive | Company Switcher → "+ Create new company" → fill name/industry → Create | New company appears in switcher, becomes active, owner role assigned to creator |
| Negative | Submit with empty name | Inline error, no company created |
| Isolation | Create a 2nd company, add a location to it, switch back to the 1st company | 1st company's Locations page must NOT show the 2nd company's location |

## 4. Role Permissions (RBAC)

| Test | Steps | Expected |
|---|---|---|
| Positive | Roles & Permissions → toggle `view_analytics` off for Supervisor → save | Matrix reflects the change immediately |
| Enforcement (client) | Log in as a Supervisor-role account | Workforce Intelligence nav item behavior should respect the permission (currently: **client-side only** — verify server-side RLS also blocks the underlying Analytics tables per `security.md` §1) |
| Edge case | Attempt to edit your own currently-logged-in role's permissions to remove your own access | Should show a warning toast (already implemented: `orgToast('Your own permissions changed...')`) |

## 5. Attendance Workflow

| Test | Steps | Expected |
|---|---|---|
| Positive: punch in | Employee app → Punch IN with valid GPS inside geofence | Session created, status shows "Clocked In", elapsed timer starts |
| Positive: punch out | Punch OUT after being clocked in | Session closed, hours calculated correctly (break time deducted if applicable) |
| Negative: double punch-in | Attempt to punch in twice within the duplicate-guard window (2 min) | Second attempt blocked with a toast, no duplicate session created |
| Negative: punch outside geofence | Punch in with GPS coordinates far from the configured location | Flagged (behavior depends on policy `gps.gpsRequired` — verify both `true` and `false` configurations) |
| Edge case: forgotten punch-out | Punch in, don't punch out, wait past `clockOut.missingPunchOutHours` | Attendance Admin's anomaly detector flags it; automation engine sends a reminder notification |
| Edge case: offline punch | Disable network, punch in | Queued locally (`st_offline_queue`), toast shown; flushes automatically when back online |

## 6. NFC Punch Workflow

| Test | Steps | Expected |
|---|---|---|
| Positive | Trigger NFC simulation on a supported/simulated device | Punch recorded same as manual punch, station id set to the tag id |
| Negative: unknown tag | Simulate an NFC tag id not registered to any location | Should be rejected or flagged — **verify this is actually checked**, not just recorded |
| Edge case: offline NFC | Disable network, trigger NFC punch | Per policy `nfc.offlineBehavior` (queue/reject/allow_unverified) — verify actual behavior matches the configured policy value |

## 7. GPS Validation

| Test | Steps | Expected |
|---|---|---|
| Positive: within radius | Punch with coordinates inside the configured geofence radius | Accepted, no anomaly flagged |
| Negative: outside radius | Punch with coordinates beyond the radius | Flagged as suspicious in Attendance Admin, security notification sent to managers |
| Edge case: no geofence configured | Punch at a location with zero geofences defined | Should not block (per `GeofenceService.validatePunchLocation`'s documented `no_geofence_configured` → valid behavior) — verify this matches intent, not an oversight |
| Edge case: remote work policy | Set `gps.remoteWorkAllowed = true`, punch from anywhere | Should bypass geofence check entirely |

## 8. Scheduling

| Test | Steps | Expected |
|---|---|---|
| Positive: create shift | Scheduling → + Shift → fill form → save | Appears in the weekly calendar |
| Positive: drag to reschedule | Drag a shift block to a different day/employee | Shift updates, status flips to "changed" if it was published, notification sent to the employee |
| Negative: conflicting shift | Create two overlapping shifts for the same employee | Conflict warning shown, save blocked unless override checked |
| Edge case: copy last week | Click "Copy Last Week" on an empty week with a populated prior week | All prior week's shifts copied as drafts |

## 9. Notifications

| Test | Steps | Expected |
|---|---|---|
| Positive: real-time cross-tab | Open Manager Dashboard and Employee App in two tabs, punch in on the employee tab | Manager tab's bell badge updates without reload |
| Positive: preferences respected | Disable "Attendance" notifications for a user, trigger a punch-in event for them | No notification created (verify via `NotifSvc.listFor` — should be empty for that category) |
| Positive: announcement fan-out | Send an announcement to "All Employees" | Every active member of the company receives a notification |
| Negative: cross-tenant leak | Switch companies, check the notification bell | Must show zero notifications from the other company |

## 10. Analytics

| Test | Steps | Expected |
|---|---|---|
| Positive: KPI accuracy | Create known attendance data (e.g. 2 late arrivals out of 10 shifts), check Attendance Rate KPI | Matches the expected calculated percentage |
| Edge case: empty state | View Workforce Intelligence for a company with zero employees | Graceful empty states, no JS errors, no NaN/undefined displayed |
| Export: CSV | Generate an Attendance Report, export CSV | Valid CSV file downloads, opens correctly in a spreadsheet app |
| Export: Excel | Same report, export Excel | Valid `.xls` opens in Excel with header row styled |
| Export: PDF | Same report, export PDF | Print dialog opens with a formatted table |

## 11. Workforce Policies

| Test | Steps | Expected |
|---|---|---|
| Positive: save + inherit | Set a company-level overtime threshold, verify a location with no override inherits it | Location view shows the company value with "company" source badge |
| Positive: location override | Set a location-level override for the same field | Location view now shows "location" source badge, value changes |
| Validation: blocked save | Set daily overtime threshold higher than max daily hours | Save blocked, error message shown inline |
| Validation: warning allowed | Set geofence radius to 10m | Save succeeds, warning shown |
| Rollback | Change a policy, then roll back via Version History | Value reverts, a new version is created for the rollback itself (reversible) |

## 12. Reports

| Test | Steps | Expected |
|---|---|---|
| Positive: all 4 report types generate without error | Generate Attendance / Hours / Schedule / Time-Off reports in turn | Each renders a populated table matching real data |
| Edge case: empty range | Generate a report for a date range with no data | Table shows a clean "no data" row, not a JS error |

## Cross-cutting: permission tests to repeat for every module above

For each workflow, additionally verify with three role levels: an Owner/Admin
(should succeed), a Manager with the relevant permission granted (should succeed),
and a role with the permission explicitly revoked (should be blocked — verify both
that the UI hides the action AND, where Supabase is connected, that the RLS policy
independently blocks it if attempted directly against the API).
