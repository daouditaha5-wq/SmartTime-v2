# SmartTime — Deployment Guide

## Environments

| Environment | Purpose | Supabase project | Config |
|---|---|---|---|
| Development | Local iteration | None (local-only mode) | No `SMARTTIME_SUPABASE_*` set — every service file runs against localStorage only |
| Testing / Staging | Pre-release verification with a real (non-production) database | Dedicated staging Supabase project | Staging URL/key, `supabase_schema.sql` applied fresh |
| Production | Real customers | Dedicated production Supabase project, separate from staging | Production URL/key, real domain, SSL |

Because every module's dual-write layer (`sbSync`/`nsSbSync`/`anSbSync`/`psSbSync` —
one per module, same pattern) checks for `window.SMARTTIME_SUPABASE_URL` /
`SMARTTIME_SUPABASE_KEY` at load time and silently no-ops if absent, **the exact same
static files work in all three environments** — only the config injection differs.

## Environment variables / configuration injection

This is a static site with no build-time environment variable substitution (no
bundler). Configuration is injected via a small inline script placed **before** the
first `<script src="...Service.js">` tag in each host page's `<head>`:

```html
<script>
  window.SMARTTIME_SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
  window.SMARTTIME_SUPABASE_KEY = 'YOUR_ANON_PUBLIC_KEY'; // anon key only — never the service_role key
</script>
```

Add this block to `app.html`, `employee.html`, and `organization.html` (the three
pages that load the shared service files) at deploy time — via your static host's
templating/environment-injection feature (e.g., Netlify's snippet injection, a small
build step that string-replaces a placeholder, or a reverse-proxy that injects the
script tag). Do not commit real production keys into the repository.

## Supabase configuration checklist

1. Create the Supabase project for the target environment.
2. Run `supabase_schema.sql` against it (via the SQL Editor or `supabase db push`).
<<<<<<< HEAD
3. Confirm RLS is enabled on all tables (47 as of the SaaS Business Layer module —
   `select tablename, rowsecurity from pg_tables where schemaname='public';` should
   show `true` for every SmartTime table).
=======
3. Confirm RLS is enabled on all 33 tables — `select tablename, rowsecurity from
   pg_tables where schemaname='public';` should show `true` for every SmartTime table.
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
4. Set up Supabase Auth (see `authentication.md` for the full flow — now wired into
   the client login flow; enable email confirmation in Auth settings per
   `supabase-production-checklist.md`).
5. Enable Realtime on the `notifications` table (Database → Replication) — this is
   what `realtimeService.js`'s `postgres_changes` subscription depends on.
<<<<<<< HEAD
6. Deploy the three Stripe Edge Functions (`supabase functions deploy
   create-checkout-session create-portal-session stripe-webhook`) and set
   `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` as Edge Function secrets — see
   `billing.md` for the full checklist, including registering the webhook in the
   Stripe Dashboard and replacing the placeholder Price IDs.
=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
6. Do **not** expose the `service_role` key anywhere client-side. Only the anon/public
   key belongs in the injected config block above.

## Static hosting

Any static host works — there is no server-side rendering or build step. Verified
compatible with:

- **Netlify / Vercel**: point at the repository root, no build command needed (or a
  trivial one if you add environment-variable injection via their snippet features).
- **GitHub Pages**: serve the repository root directly; add the config script block
  as a committed (non-secret, staging-only) file if using Pages for a public staging
  environment, or keep production keys out of GitHub Pages entirely.
- **S3 + CloudFront / any CDN**: upload the files as-is; set `Cache-Control` headers
  per §"Caching" below.

## Caching

- HTML files (`app.html`, `employee.html`, etc.): `Cache-Control: no-cache` — these
  should always be revalidated so config injection and any hotfix takes effect
  immediately.
- JS/CSS service files (`policyEngine.js`, `notification-ui.css`, etc.): safe to cache
  aggressively (`Cache-Control: public, max-age=31536000, immutable`) **only if** you
  adopt a cache-busting filename strategy (e.g., append a content hash) before
  production launch — today these files have stable names with no versioning, so an
  aggressive cache would serve stale code after a deploy. Until versioned filenames
  are added, use a moderate cache (`max-age=3600`) as a safer default.

## SSL / domain

Standard requirements for any SaaS: HTTPS enforced (no plaintext HTTP), valid
certificate (Let's Encrypt via your host, or a managed cert), and a `Strict-Transport-
Security` header once HTTPS is confirmed working end-to-end. No SmartTime-specific
requirements beyond what any static site needs.

## Deployment checklist (pre-launch)

- [ ] Supabase production project created, `supabase_schema.sql` applied
- [ ] RLS confirmed enabled on all tables (query in §"Supabase configuration" above)
- [ ] Config injection script added to `app.html`/`employee.html`/`organization.html`
      with production keys (anon key only)
- [x] Real authentication (Supabase Auth) wired in place of the demo credential
      array — see `authentication.md`. Still required before go-live: enable email
      confirmation in the Supabase project's Auth settings, and add the config
      injection script (previous checklist item) with real production keys.
- [ ] HTTPS + valid certificate confirmed on the production domain
- [ ] Realtime enabled on the `notifications` table
- [ ] `backup-strategy.md` reviewed and a first backup taken before go-live
- [ ] `incident-response.md` reviewed by whoever holds the pager
