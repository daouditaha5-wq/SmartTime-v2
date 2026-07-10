# SmartTime — Business Rules Catalog

> New document (see note in `architecture.md`). This is the human-readable catalog of
> every configurable rule the Workforce Policies Engine ships with, and — just as
> important — an honest account of which existing modules actually consult these
> rules today versus which ones could but don't yet.

## 1. The 16 policy categories (as configured in the Workforce Policy Center)

| Category | Example configurable fields |
|---|---|
| General Attendance | Require punch for shift, allow unscheduled punches, default timezone |
| Working Hours | Daily/weekly expected & max hours, minimum hours, shift duration, schedule type (fixed/flexible/split/rotating), grace periods before/after shift |
| Break Policies | Paid/unpaid, meal/coffee break length, mandatory breaks, auto-deduction, manual approval, min/max duration, reminders |
| Overtime Rules | Daily/weekly thresholds, double-overtime threshold, weekend/holiday/night multipliers, approval requirement, max OT/week |
| Night Shift Rules | Enabled, window (start/end time), pay multiplier |
| Weekend Rules | Weekend pay multiplier |
| Clock-In Rules | Early punch allowance, late tolerance, missed-punch action (flag/block/autocreate) |
| Clock-Out Rules | Missing-punch-out threshold, auto punch-out, forgotten-punch reminders |
| Clock Corrections | Duplicate-punch cooldown, manual correction permission, general tolerance |
| GPS Validation | Required or not, default geofence radius, accuracy threshold, remote-work allowance, field-employee mode, disable switch |
| Geofencing | Per-location lat/lng + radius (separate sub-panel; feeds the GPS Validation category's runtime checks) |
| NFC Rules | Multiple tags per location, tag expiration, validation timeout, offline behavior, lost-tag workflow |
| Approval Rules | Which actions require manager approval (leave, overtime, punch edits, schedule changes) |
| Time-Off Policies | Per leave-type (vacation/sick/personal/unpaid/emergency/parental) accrual, max balance, carry-over, approval requirement |
| Holiday Rules & Calendar | Pay eligibility, pay multiplier, OT stacking; plus the actual calendar of dates (seedable from a country profile or added manually) |
| Compliance | Country profile selector (CA/US/FR/GB/AU/Custom) — drives which national holidays can be seeded |
| Payroll (Foundation) | Pay period, time-rounding rule — stored and validated now; **no payroll module consumes them yet**, per the brief's explicit "foundation only" instruction |

Every field above has a platform-level default (so a brand-new company works
correctly with zero configuration) and can be overridden at the company level or,
for GPS/NFC/clock/break/overtime fields, at the location level.

## 2. Integration status — what's real today, honestly

This is the section most worth reading carefully. "Build a business rules engine" and
"every existing module must automatically respect those policies" are two different
claims, and only the first one is fully true today.

### Fully wired (a change in the Policy Center changes real behavior immediately)

- **Attendance Admin anomaly detection** (`app.html`): the "flag missing punch-out
  after N hours" and "flag GPS anomaly beyond N meters" thresholds now read from
  `PolicyEngine.getValue(companyId, 'clockOut.missingPunchOutHours')` and
  `'gps.geofenceRadiusMeters'` respectively, falling back to the original hardcoded
  values (12 hours / 1000m) only if the Policy Engine files somehow aren't loaded.
  Change the policy, revisit Attendance Admin, the anomaly list changes.

### Built, tested, ready to call — not yet wired into an existing call site

- **`RulesEngine.evaluatePunch()`** — a complete, correct replacement for how
  Attendance *could* decide late/early/geofence/holiday status on every punch. The
  existing punch-recording code in `employee.html` and `app.html` has its own
  hardcoded math (`actualMin > shiftStart + 10`, a single global `st2_geo` object)
  that still runs exactly as before. Swapping that math for `RulesEngine` calls is a
  real, scoped follow-up — not done here because it means editing existing,
  already-shipped attendance functions, which both this module's and the Employee
  Mobile module's briefs say to avoid without it being the explicit point of the work.
- **`RulesEngine.calculateOvertimeSplit()`** — Analytics' overtime KPI
  (`analyticsService.js`'s `productivityKPIs()`) currently computes "hours beyond
  40/week" with its own inline math, not through this function. Same story: ready,
  not yet the thing Analytics calls.
- **`GeofenceService.validatePunchLocation()`** — a real superset of the single
  hardcoded geofence check that's lived in `employee.html`/`app.html` since the
  Attendance module was built (single center point, no per-location config, no
  remote-work exception). Not yet the function those files call.
- **`HolidayService.isHoliday()`** — nothing in Scheduling or Attendance currently
  checks whether a given shift date is a holiday. The calendar and the query function
  both exist and work; no caller uses it yet.
- **Time-Off policies** (accrual/max-balance/carry-over) — configured in the Policy
  Center, stored correctly, but the existing Leave module (`app.html`'s
  `submitLeave()`/leave-balance display) still uses its own hardcoded starting
  balances rather than reading `PolicyEngine.getValue(..., 'timeOff.types.vacation.accrualDaysPerYear')`.

### Why the line was drawn here

Wiring every one of the "ready" items above into its existing call site touches five
or six already-shipped, already-tested functions across two files that other modules'
briefs specifically said not to restructure. Each one is a small, well-defined change
(swap a hardcoded constant for a `PolicyEngine`/`RulesEngine` call, same pattern as
the Attendance Admin integration that *was* done) — genuinely a follow-up task list,
not a redesign, and one that can be done incrementally, one call site at a time,
without risk to the modules that already work.

## 3. Policy validation — what gets blocked vs. warned

`PolicyValidator` distinguishes `error` (blocks saving) from `warning` (saves, but
flags the risk). Examples of each, drawn directly from the shipped rules:

- **Error**: setting the daily overtime threshold higher than the maximum daily
  hours allowed — overtime could mathematically never trigger.
- **Error**: minimum break duration greater than maximum break duration.
- **Warning**: geofence radius under 20 meters — technically valid, but likely to
  cause false rejections from ordinary GPS drift on mobile devices.
- **Warning**: mandatory breaks enabled with no minimum duration configured.

The full list of rules lives in `policyValidator.js`, each one a small pure function
registered with `PolicyValidator.registerRule(name, fn)` — adding a new validation
rule later never requires touching the validator's core `validate()` runner.
