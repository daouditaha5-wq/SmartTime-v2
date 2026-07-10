# SmartTime — Company Onboarding

## Flow

```
Visitor → login.html (signup) → email verification → onboarding.html wizard:

  1. Company Details    (name, legal name, business number)
  2. Region              (country, province, timezone, currency, language)
  3. Industry             (industry, company size)
  4. Branding             (address, phone, website, logo initials) — skippable
  5. First Location       (name, address)
  6. Choose a Plan        (plan + billing cycle)
  7. Payment               (Stripe Checkout, or skip if Stripe isn't configured)
  8. First Manager         (invite — skippable)
  9. Done → app.html
```

This is the wizard `onboarding.html` implements, matching the exact sequence this
module's brief specifies. Steps 1 (Create account) and 2 (Verify email) happen in
`login.html`, which already existed from the Authentication module — the wizard
picks up immediately after verification, it doesn't duplicate signup.

## Autosave and resume — how it actually works

Every step's data is written to `localStorage` (`st7_onboarding_wizard`) the moment
`handleNext()` runs — not just when the whole wizard finishes. Closing the tab,
losing connectivity, or crashing mid-wizard and reopening `onboarding.html` calls
`OnboardingSvc.startOrResume(companyId)`, which:

- If a wizard session already exists **for this same company**, resumes at the
  exact step and with the exact field values last saved.
- If no session exists, or it belonged to a different company, starts fresh at
  step 1.

This is genuinely real — verified with unit tests
(`tests/onboardingService.test.js`) that specifically check the "same company
resumes, different company doesn't" distinction, not just that *some* data
persists.

## Why company creation happens where it does

The company record itself is created in `login.html`, not `onboarding.html` — and
at one of two different moments depending on whether email confirmation is enabled:

- **Confirmation disabled**: company created immediately after signup, before the
  wizard even starts.
- **Confirmation enabled** (the recommended, secure default — see
  `authentication.md`): company creation is **deferred until the person's first
  real sign-in after clicking the verification link**, specifically so an
  unverified, possibly-abandoned signup never leaves an orphaned company record
  behind.

`onboarding.html` always operates on an already-existing company — it never creates
one itself. This keeps the wizard's job narrowly "collect the rest of the setup
details," not "own company creation," which would have meant duplicating logic
`login.html` already has.

## What the wizard actually writes

| Step | Where it's saved |
|---|---|
| Company Details, Region, Industry, Branding | `companies` table fields (name, timezone, currency, industry, address, etc. — the same columns `organization.html`'s Company Profile page already edits) |
| First Location | `locations` table (same shape `organization.html`'s Locations page already manages) |
| Plan | `subscriptions` table via `SubscriptionSvc.startTrial()` |
| Payment | Stripe Checkout Session — see `billing.md` |
| First Manager | An invitation via `InvitationSvc.createInvite()` — the same underlying `invitations` data `organization.html`'s Team & Invitations page already owns |

No new tables were introduced for onboarding-specific data beyond
`st7_onboarding_wizard`'s progress tracker itself — every actual business record the
wizard collects lands in a table that already existed before this module.

## Known gap

The wizard currently writes company/location/subscription data directly to
`localStorage` (dual-writing to Supabase when configured, same pattern as
everywhere else) rather than through `organization.html`'s own render functions.
This means a company created via `onboarding.html` needs `organization.html` and
`app.html` to independently read the same underlying keys correctly to display it —
which they already do (same keys, same shapes), but this wasn't re-verified against
every single render path in those files as part of this module, only against the
specific fields the wizard writes. Flagged as a real, narrow verification gap rather
than assumed complete.
