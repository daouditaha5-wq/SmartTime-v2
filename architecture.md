# SmartTime — Architecture

> This file did not exist before the Workforce Policies Engine module. Prior modules
> (Multi-Tenant, Notifications, Analytics) documented themselves in module-specific
> files (`NOTIFICATION_SYSTEM_ARCHITECTURE.md`, `ANALYTICS_ARCHITECTURE.md`). This
> document is the first attempt at a single project-wide architecture reference, per
> this module's deliverable list. It's new, not "updated" from a prior version.

---

## 1. System shape

SmartTime is a set of standalone HTML files sharing a browser's `localStorage` as its
database, with an optional Supabase mirror activated per-file by the same
`window.SMARTTIME_SUPABASE_URL` / `SMARTTIME_SUPABASE_KEY` convention everywhere.

```
index.html / login.html   — public marketing + auth
employee.html              — Employee Mobile App (own screens, own nav, own storage keys)
app.html                   — Manager Dashboard (Attendance, Scheduling, Analytics,
                              Workforce Intelligence, Workforce Policies, ...)
organization.html          — Company Administration (multi-tenant: companies,
                              locations, roles, invitations, settings)
```

Each file is self-contained (inline `<style>` + inline `<script>`) and pulls in
*shared service files* via plain `<script src>` tags — there is no bundler, no build
step, no module system beyond that. A shared file is just an IIFE assigned to a global
name (`PolicyEngine`, `AnalyticsSvc`, `NotifSvc`, ...) that the host page's inline
script calls into.

---

## 2. Where the Policy Engine sits

```
                          ┌─────────────────────────┐
                          │   policyUI.js (admin)   │  ← app.html mounts this
                          └───────────┬─────────────┘
                                      │ calls
                          ┌───────────▼─────────────┐
                          │     policyEngine.js      │  ← THE public facade
                          │  (getValue / getEffectivePolicy /
                          │   savePolicy / isLatePunch / ...)
                          └──┬────────┬────────┬─────┘
                 ┌───────────┘        │        └───────────┐
     ┌───────────▼──────┐ ┌──────────▼─────────┐ ┌─────────▼──────────┐
     │ policyService.js  │ │ policyInheritance.js│ │ policyValidator.js │
     │ (storage/versions/│ │  (4-level merge)     │ │  (conflict rules)  │
     │  audit log)        │ │                      │ │                    │
     └───────────────────┘ └──────────────────────┘ └────────────────────┘

     ┌────────────────────┐  ┌─────────────────────┐  ┌────────────────────┐
     │  rulesEngine.js     │  │  holidayService.js   │  │ geofenceService.js │
     │ (attendance-facing  │  │ (calendar + country   │  │ (per-location GPS │
     │  decisions: late,   │  │  compliance profiles) │  │  validation)       │
     │  overtime, breaks)  │  │                        │  │                    │
     └──────────┬──────────┘  └───────────────────────┘  └────────────────────┘
                │ calls PolicyEngine + HolidayService + GeofenceService
                ▼
     Attendance / Scheduling / Notifications / Analytics
     (existing modules — call RulesEngine when they choose to integrate;
      see business-rules.md §"Integration status" for exactly what's
      wired today vs. what's ready-to-call)
```

Every arrow in that diagram is a real function call in the shipped code, not an
aspirational sketch — you can trace `PolicyUI.saveCategory()` → `PolicyEngine.savePolicy()`
→ `PolicyValidator.validate()` + `PolicyService.savePolicy()` → `PolicyInheritance` (used
inside `getEffectivePolicy` for the preview) directly in the source.

---

## 3. Policy inheritance flow

```
Platform Default  ──────▶  Company Policy  ──────▶  Location Policy  ──────▶  Employee Exception
 (always exists,           (optional override;       (optional override;       (optional override;
  ships with the code)      st6_policy_company_<id>)  st6_policy_location_<id>) st6_policy_employee_<id>)

At each arrow: PolicyInheritance.deepMerge(base, override) — override wins field-by-
field, anything it doesn't mention falls through unchanged from the level before it.

PolicyEngine.getEffectivePolicy(companyId, {locationId, employeeId}) walks all four
levels in order and returns { value: <merged policy>, sources: <field → level map> }.
The `sources` map is what lets the Workforce Policy Center UI show a badge next to
every field saying which level actually set its current value.
```

---

## 4. Rule evaluation flow (a punch, end to end)

```
Employee punches in (via NFC, QR, or manual — any existing entry point)
        │
        ▼
Caller builds a context: { companyId, locationId, employeeId,
                            scheduledStartTime, punchTime, gps }
        │
        ▼
RulesEngine.evaluatePunch(context)
        │
        ├─▶ PolicyEngine.isLatePunch(...)      — reads workingHours.gracePeriodAfterMin
        ├─▶ PolicyEngine.isEarlyPunch(...)     — reads workingHours.gracePeriodBeforeMin
        ├─▶ GeofenceService.validatePunchLocation(...) — reads gps.* policy + geofences table
        └─▶ HolidayService.isHoliday(...)      — checks the company's holiday_calendar
        │
        ▼
Returns { isLate, minutesLate, isEarly, geofence:{valid,reason,distanceMeters},
          isHoliday, holidayPayEligible, warnings[] }
        │
        ▼
Caller (Attendance code) decides what to do with that — show a toast, flag an
exception, block the punch, etc. RulesEngine never touches the DOM or storage
directly; it's pure decision-making.
```

---

## 5. Overtime calculation flow

```
RulesEngine.calculateOvertimeSplit(companyId, {
  dailyHoursWorked, weeklyHoursWorked, isWeekend, isNightShift, isHoliday
})
        │
        ▼
PolicyEngine.overtimeThresholds(companyId, context)
   → { dailyHours, weeklyHours, doubleHours, requiresApproval }
        │
        ▼
regular   = min(dailyHoursWorked, dailyThreshold)
overtime  = max(0, min(dailyHoursWorked, doubleThreshold) - dailyThreshold)
doubleOT  = max(0, dailyHoursWorked - doubleThreshold)
        │
        ▼
multiplier = max(1, holiday ? holidayMultiplier
                      : weekend ? weekendMultiplier
                      : 1,
                  nightShift ? nightMultiplier : 1)
        │
        ▼
Returns { regularHours, overtimeHours, doubleOvertimeHours, appliedMultiplier,
          weeklyOvertimeTriggered, requiresApproval }
```

---

## 6. GPS validation flow

```
GeofenceService.validatePunchLocation(companyId, locationId, {lat,lng,accuracyMeters}, context)
        │
        ▼
cfg = PolicyEngine.geofenceConfig(companyId, context)
        │
        ├─ cfg.required === false?  → valid (GPS not required by policy)
        ├─ cfg.remoteWorkAllowed?    → valid (policy explicitly allows remote work)
        ├─ no lat/lng provided?      → invalid: 'no_gps_data'
        ├─ accuracy worse than cfg.accuracyThresholdMeters? → invalid: 'accuracy_too_low'
        │
        ▼
geofences = GeofenceService.listGeofences(companyId, locationId)
        │
        ├─ none configured → valid (nothing to check against — don't block)
        ├─ within any geofence's radius (haversine distance) → valid
        └─ outside all of them → invalid: 'outside_geofence', nearest distance reported
```

---

## 8. Authentication layer (added in a later module)

`login.html` no longer contains any authentication logic of its own — it's a thin
UI shell over four shared service files, in the same architectural pattern as every
other module in this document:

```
login.html
    │
    ▼
authService.js       — the only file that calls supabase.auth.*
sessionManager.js     — bridges a real Supabase session into the SAME
                         st_session/st_user localStorage shape every
                         protected page already reads
userService.js         — auth.users → profiles → company_users → employees
permissionService.js   — page/action-level permission checks
```

The key architectural property this preserves: `app.html`, `employee.html`, and
`organization.html`'s existing auth guards (a small inline check at the top of each
page's script, reading `localStorage.getItem('st_session')`) are **completely
unchanged**. They never needed to know how that localStorage got populated, and
still don't — full detail in `authentication.md`.

<<<<<<< HEAD
## 9. SaaS Business Layer (added in a later module)

The first genuine server-side code in this project: three Supabase Edge Functions
(`supabase/functions/*/index.ts`) handle everything requiring Stripe's secret key.
Everything else follows the established pattern — new service files
(`subscriptionService.js`, `stripeService.js`, `emailService.js`,
`onboardingService.js`, `invitationService.js`, `superAdminService.js`) and three new
pages (`onboarding.html`, `billing.html`, `platform-admin.html`) — with the same
"never trust the client with payment state" discipline every RLS policy in this
project already follows: the client can *request* a checkout or portal session, but
only a signature-verified Stripe webhook, processed server-side, is allowed to
actually change a subscription's state. Full detail in `billing.md` and
`subscriptions.md`.

## 10. What's NOT in this document

Deployment topology, CI/CD, and hosting are out of scope — SmartTime today is static
HTML/JS/CSS files with no build step, deployable to any static host, PLUS three
Supabase Edge Functions (§9) for the one class of operation that genuinely requires
server-side secret-key access. "Server-side" everywhere else in this document still
means "what would run in Supabase" (Postgres + RLS), which is described where
relevant but not implemented beyond the SQL schema itself.
=======
## 9. What's NOT in this document

Deployment topology, CI/CD, and hosting are out of scope — SmartTime today is static
HTML/JS/CSS files with no build step, deployable to any static host. There is no
server-side code in this codebase; "server-side" in this document always means "what
would run in Supabase" (Postgres + RLS + optionally Edge Functions), which is
described where relevant but not implemented beyond the SQL schema itself.
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
