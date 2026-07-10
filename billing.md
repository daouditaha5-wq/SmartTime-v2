# SmartTime — Billing & Payments

## Architecture

Stripe integration follows the same split every Supabase-dependent piece of
SmartTime already uses: a **publishable key** (safe client-side, like Supabase's
anon key) drives `stripeService.js`, and the **secret key** never leaves the server
— it lives only in two Supabase Edge Functions.

```
billing.html / onboarding.html
        │
        ▼
stripeService.js (publishable key only)
        │
        ├─ startCheckout() ──▶ supabase/functions/create-checkout-session
        │                       (secret key, creates a real Stripe Checkout
        │                        Session, verifies the caller owns the company)
        │                       ──▶ stripeClient.redirectToCheckout()
        │
        └─ openBillingPortal() ──▶ supabase/functions/create-portal-session
                                    ──▶ Stripe-hosted portal (update card,
                                        view invoices, cancel/reactivate —
                                        all inside Stripe's own UI)

Stripe ──(webhook)──▶ supabase/functions/stripe-webhook
                        (secret key, verifies signature, is the ONLY writer
                         of subscriptions.state for anything payment-related)
```

**Why the client never writes subscription state directly:** the same "never trust
the client" principle every RLS policy in this project already follows. A company
owner's browser can *ask* to start a checkout or open a portal, but only a verified
Stripe webhook event — signature-checked, processed server-side — is allowed to
actually mark a subscription `active`, `past_due`, or `cancelled`.

## Deployment status — what's real vs. not yet exercised

**Real, complete, correct code:** all three Edge Functions, `stripeService.js`,
the full plan catalog (`subscriptionService.js`), the billing dashboard
(`billing.html`), and the database schema (`plans`, `subscriptions`,
`billing_customers`, `billing_events`, `payment_methods`, `invoices`).

**Not yet exercised against a live Stripe account** — no live Supabase project is
connected in this development environment (the same honest limitation documented
for every other Supabase-dependent feature in this project). Specifically still
required before real payments can flow:

1. Create the 4 plans as real Stripe Products with monthly/yearly Prices.
2. Replace the `price_REPLACE_*` placeholders in
   `supabase/functions/create-checkout-session/index.ts` with the real Price IDs.
3. Deploy all three Edge Functions (`supabase functions deploy ...`).
4. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` as Supabase Edge Function
   secrets — never as a client `.env` value (see `.env.production.example`).
5. Register the webhook endpoint in the Stripe Dashboard, enabling exactly the 5
   event types `stripe-webhook/index.ts`'s header comment lists.
6. Set `window.SMARTTIME_STRIPE_PUBLISHABLE_KEY` alongside the existing Supabase
   config injection (see `deployment-guide.md`).

## Plan catalog

| Plan | Monthly | Yearly | Employees | Locations | Managers | Analytics | Workforce Intelligence |
|---|---|---|---|---|---|---|---|
| Starter | $39 | $390 | 10 | 1 | 2 | ✗ | ✗ |
| Professional | $79 | $790 | 25 | 3 | 5 | ✓ | ✗ |
| Business | $149 | $1,490 | 75 | 10 | 15 | ✓ | ✓ |
| Enterprise | Custom | Custom | Unlimited | Unlimited | Unlimited | ✓ | ✓ |

This table is data (`subscriptionService.js`'s `PLANS` object, mirrored in the
`plans` table), not code — see `subscriptions.md` for what "plan-gated" actually
means today versus what's designed but not yet enforced everywhere.

## Failed payment handling

`invoice.payment_failed` (handled in `stripe-webhook/index.ts`) transitions the
subscription to `past_due` — per `subscriptionService.js`'s `accessLevelFor()`, this
is a **grace period**, not an immediate lockout (`full_with_warning` access level).
A payment-failed email is queued via `emailService.js`'s `paymentReceipt`/dunning
templates. Stripe's own retry logic (Smart Retries, configurable in the Stripe
Dashboard) handles the actual retry cadence — SmartTime doesn't reimplement retry
scheduling itself.

## Tax support

Not implemented. Stripe Tax (automatic tax calculation) is a Stripe Dashboard
setting that can be enabled on the Checkout Session creation call in
`create-checkout-session/index.ts` (`automatic_tax: { enabled: true }`) without any
SmartTime-side changes — flagged as a one-line addition once tax jurisdiction
requirements are known, not implemented speculatively here.
