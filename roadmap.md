# SmartTime — Roadmap

<<<<<<< HEAD
> Updated with the SaaS Business Layer module's real follow-ups. Earlier note (see
> `architecture.md`) still applies: this reflects actual codebase state, not a
> wishlist.

## SaaS Business Layer follow-ups (newest, most urgent for real revenue)

1. **Deploy the three Stripe Edge Functions and complete the Stripe Dashboard setup**
   — real Products/Prices, webhook registration, secrets. See `billing.md`'s
   deployment checklist. This is the single item that turns "billing code exists"
   into "billing works."
2. **Wire a subscription-state route guard into `app.html`/`employee.html`/
   `organization.html`.** `SubscriptionSvc.accessLevelFor()` is correct and tested;
   nothing currently calls it to actually restrict access when a subscription is
   suspended/cancelled/archived. See `subscriptions.md`.
3. **Enforce plan-based feature gating in the UI.** `SubscriptionSvc.hasFeature()`
   correctly distinguishes plans; nothing currently hides the Workforce Intelligence
   nav item from a Starter-plan company. Same file, same "ready, not wired" status.
4. **Schedule `trialEnding` emails.** The template and queue function exist; nothing
   calls them on a schedule yet. Needs a real cron (Supabase Edge Function scheduled
   trigger), not another client-side `setInterval`.
5. **Consolidate `invitationService.js`'s new app.html invite modal with
   organization.html's original wizard** if/when it's worth the risk of touching
   organization.html's working code — right now they're two UIs over one shared data
   table, which is correct but not visually unified.
=======
> New document (see note in `architecture.md`). Reflects the actual state of the
> codebase after the Workforce Policies Engine module, not a general product wishlist.
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305

## Immediate follow-ups (small, scoped, no redesign required)

These are the specific "ready but not wired" integration points called out in
`business-rules.md` §2 — each is a well-defined, low-risk change:

1. **Wire `RulesEngine.evaluatePunch()` into the actual punch-in call sites** in
   `employee.html` and `app.html`, replacing their local hardcoded late-tolerance and
   geofence math. Requires sign-off to edit those existing functions.
2. **Wire `RulesEngine.calculateOvertimeSplit()` into `analyticsService.js`'s**
   `productivityKPIs()` overtime calculation.
3. **Wire `HolidayService.isHoliday()` into Scheduling**, so a shift on a configured
   holiday can show a badge and factor into holiday-pay-eligible hours in Analytics.
4. **Wire per-leave-type accrual/max-balance policy values into the Leave module's**
   balance display, replacing its current hardcoded starting balances.
5. **Per-type Time-Off editor in the Policy Center** — today the Time-Off panel is
   read-only (shows the resolved accrual/balance/carry-over per type); editing
   requires going through the underlying policy JSON. A dedicated inline editor per
   leave type is a contained UI addition, not an architecture change.

## Payroll module (foundation exists, module does not)

`payroll` policy category (pay period, time-rounding rule) is configured and
validated today with **zero consumer** — per this module's explicit "foundation
only" instruction. Building the actual Payroll module would:
- Read `PolicyEngine.getValue(companyId, 'payroll.payPeriod')` and
  `'payroll.roundingRuleMinutes'` to determine pay period boundaries and how punch
  times round.
- Consume `RulesEngine.calculateOvertimeSplit()` output directly for pay calculation
  — that function already returns exactly the regular/OT/double-OT hour split a
  payroll run needs.
- Need its own new tables (`payroll_runs`, `pay_stubs`, etc.) — none exist yet.

## AI Assistant (foundation exists in a prior module, not this one)

The Analytics module's `insightEngine.js` already ships the rule-registry pattern
(`registerRule(name, fn)` / `runAll(context)`) an AI layer would plug into — see
`ANALYTICS_ARCHITECTURE.md` §5 for the exact extension point. The Workforce Policies
Engine's contribution to that future work is that `PolicyEngine.getEffectivePolicy()`
gives an AI assistant a clean, single call to answer "what are this company's actual
rules right now" without needing to understand the inheritance cascade itself.

## Multi-country compliance depth

`holidayService.js`'s `COUNTRY_PROFILES` ships a deliberately small, honest starter
set (5 major holidays each for Canada/US/France/UK/Australia) rather than claiming
full statutory accuracy. Real compliance work — observed-date shifting rules (e.g. a
holiday that falls on a weekend moving to the following Monday), provincial/state-
level holidays layered under national ones, and the labor-law nuances that differ
per jurisdiction (mandatory break lengths, maximum consecutive work days, etc.) — is
genuinely a legal-research task, not something to fake as complete. The
`compliance.country` policy field and the `COUNTRY_PROFILES` data shape are built to
absorb that depth later without a redesign: adding accuracy means adding data to an
existing structure, not new code paths.

## Employee-level exceptions UI

`employee_exceptions` table and the `level: 'employee'` inheritance tier are both
fully functional in the engine (`PolicyEngine.savePolicy('employee', employeeId, ...)`
works today), but the Workforce Policy Center's UI only exposes a scope switcher for
Company-wide vs. per-Location editing — there's no "add an exception for this specific
employee" panel yet. The engine doesn't need changes for this; it's purely an
additional UI surface.

## Location-level and department-level policy UI

Department-level policy (`Employee Exception` sits below a not-yet-built
`Department Policy` tier the original brief mentions as "(future)") isn't
implemented — the inheritance chain currently has exactly 4 levels
(platform/company/location/employee), matching what `policyInheritance.js` ships
with. Adding a department tier means inserting one more level into `LEVELS` and one
more `getPolicy()` call in `PolicyEngine.getEffectivePolicy()` — a small, contained
change when department-level policy becomes a real requirement.
