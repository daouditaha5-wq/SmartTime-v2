# SmartTime — Subscription Lifecycle

## The state machine

```
trial ──▶ active ──▶ past_due ──▶ suspended ──▶ cancelled ──▶ archived
  │                                                  ▲            │
  └──────────────────▶ cancelled ◀────────────────────────────────┘
                                    (reactivation)
```

Defined once, in `subscriptionService.js`'s `VALID_TRANSITIONS`, and enforced by
`transitionState()` — an invalid transition (e.g. `trial` straight to `suspended`,
skipping `active`/`past_due`) throws rather than silently succeeding. This is a
pure function, unit-tested (`tests/subscriptionService.test.js`) without needing a
live backend to verify the rules are correct.

## What each state means for application access

| State | Access level | What the user sees |
|---|---|---|
| `trial` | Full | Everything works; trial countdown shown in `billing.html` |
| `active` | Full | Normal paid operation |
| `past_due` | Full, with warning | A failed payment — grace period, not a lockout. The app keeps working while Stripe retries the card. |
| `suspended` | Read-only | Data is visible but new records (shifts, punches, invites) can't be created |
| `cancelled` | Read-only | Same as suspended — access continues until the paid period actually ends, then the account moves to `archived` |
| `archived` | Blocked | Terminal state. Data isn't deleted (see `backup-strategy.md`'s data retention notes) but the application refuses access. |

`SubscriptionSvc.accessLevelFor(state)` is the single function that answers "what
should the app do right now" — any future integration point (a route guard, a
banner, a feature lock) should call this rather than re-deriving the mapping.

## Honest integration status

**Designed, tested, correct:** the full state machine, the access-level mapping, and
`SubscriptionSvc.checkLimit()`/`hasFeature()` for plan-based gating.

**Not yet wired into a route guard.** There is currently no code in `app.html`,
`employee.html`, or `organization.html` that actually calls `accessLevelFor()` and
restricts the UI when a subscription is `suspended`/`cancelled`/`archived`. This
module's own rules said not to modify those existing pages' guard logic without that
being the explicit point of the work — adding a subscription-aware access guard to
three already-shipped pages is exactly that kind of change, and is flagged here as a
real, scoped follow-up rather than silently left undone. See `roadmap.md`.

**Plan feature-gating is also not yet enforced in the UI.** `SubscriptionSvc.hasFeature(companyId, 'analytics')`
correctly returns `false` for a Starter-plan company, but nothing in
`app.html` currently checks this before rendering the Workforce Intelligence nav
item — this is the exact "no plan-tier feature gating exists" gap
`CUSTOMER_READINESS_REVIEW.md` and `known-limitations.md` already flagged, now with
the actual enforcement function ready to be called.

## Usage tracking

`SubscriptionSvc.computeUsage(companyId)` counts active employees, locations, and
managers directly from the same `st3_members`/`st3_locations` data every other
module already reads — no separate usage-tracking system was built, since the real
numbers already exist. `checkLimit()` compares that live count against the current
plan's limits and returns `{allowed, current, limit, remaining, atLimit}` —
`billing.html`'s usage bars are a direct render of this function's output, not a
separate calculation.

## Trial handling

`startTrial(companyId, planId)` records both a `subscriptions` row (state=`trial`)
and a `trial_history` row (for the "did this trial convert" question a Super Admin
would ask — see `platform-admin.md`). `isTrialExpired()`/`trialDaysRemaining()` are
pure date-math functions, unit-tested directly.

**Trial-ending email**: `emailService.js`'s `trialEnding` template exists and is
correct; nothing currently calls `EmailSvc.queue('trialEnding', ...)` on a schedule
(e.g. "3 days before trial ends"). This requires a scheduled job — the same
"client-side automation engine vs. a real server-side cron" tradeoff already
documented for the Notification module's automation engine
(`NOTIFICATION_SYSTEM_ARCHITECTURE.md` §4) applies here identically, and the same
recommendation (move to a Supabase Edge Function on a schedule) is the real fix.
