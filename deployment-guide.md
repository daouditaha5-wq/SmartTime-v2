# SmartTime — Deployment Guide (Build & Release Workflow)

> This document covers the *workflow*: install, build, deploy, rollback. For
> environment/hosting/Supabase configuration details, see `deployment.md` (written
> during the security audit pass) and `production-architecture.md` — this file
> doesn't repeat that content, it tells you the steps in order.

## Installation

```bash
git clone <repository-url> smarttime
cd smarttime
npm install   # installs nothing but the test runner's zero dependencies today —
              # see package.json; Node's built-in test runner needs no packages
```

There is no `npm install` step required to *run* the application — it's static
files. The `package.json` in this repository exists solely to make `npm test`
work (see `testing.md`).

## Dependencies

Zero runtime dependencies. Every shared service file (`policyEngine.js`,
`analyticsService.js`, etc.) is vanilla JavaScript with no imports beyond the browser
globals and each other (loaded via `<script src>` in a specific order — see
`modules.md` §"Load order requirements"). The only external dependency the
*deployed* application pulls in at runtime is the Google Fonts stylesheet (Inter
font) and, conditionally, the Supabase JS SDK from a CDN
(`@supabase/supabase-js@2`) — which only loads/activates if
`SMARTTIME_SUPABASE_URL`/`KEY` are set.

## Build process

**There is no build process.** No bundler, no minification, no transpilation. This
is a deliberate, documented architectural choice carried through every module (see
`architecture.md` §1). "Building" SmartTime means nothing more than having the
correct set of files in one directory.

## Environment variable injection (the actual "config" step)

Since there's no build step, environment configuration happens by editing a small
inline script block directly into three files before deploying. Add this
immediately before the first `<script src="...Service.js">` tag:

```html
<script>
  window.SMARTTIME_SUPABASE_URL = 'https://YOUR_PROJECT.supabase.co';
  window.SMARTTIME_SUPABASE_KEY = 'YOUR_ANON_KEY';
</script>
```

Apply this to `app.html`, `employee.html`, and `organization.html`. Do this via your
host's environment-injection/templating feature so the values differ correctly
between staging and production deploys of the *same* files — see your host's docs
(Netlify snippet injection, a tiny pre-deploy string-replace script, or a
reverse-proxy substitution are all valid approaches; none is prescribed here since
none is required by the application itself).

## Deployment steps

1. Confirm `supabase-production-checklist.md` is fully checked for the target
   Supabase project.
2. Inject the correct `SMARTTIME_SUPABASE_URL`/`KEY` for the target environment
   (staging vs. production — different Supabase projects, per
   `production-architecture.md` §2 "Project separation").
3. Upload/sync the entire repository root (all `.html`, `.js`, `.css` files) to the
   static host. `SmartTime.html` and `preview.html` are legacy and can be omitted
   from a production deploy without affecting functionality.
4. Verify the deployed `index.html` loads and its metadata (`view-source:`, check
   the `<link rel="canonical">` tag) points at the correct domain for that
   environment.
5. Run through `launch-checklist.md`'s "Final User Acceptance Testing" section
   against the live deployed URL, not just localhost.
6. Confirm HTTPS is active and the certificate is valid before announcing the URL
   anywhere public.

## Rollback process

Because there's no build artifact versioning today (no content-hashed filenames —
see `deployment.md` §"Caching" for the caveat this creates), rollback means
re-deploying the previous known-good set of files:

1. Keep the previous deployment's files available (most static hosts — Netlify,
   Vercel — keep automatic deploy history; if using raw S3/CDN, maintain your own
   versioned folder structure, e.g. `releases/2026-07-09/`).
2. Re-point the host's "current" deploy at the previous release folder, or
   re-upload the previous file set.
3. Because the database (Supabase) is shared across releases and not versioned
   per-deploy, a rollback of *frontend files* does not undo any *data* changes — if
   the incident required a data rollback too, follow `backup-strategy.md`'s
   recovery procedure separately; the two rollback paths are independent.
4. Verify via `launch-checklist.md`'s smoke-test items before declaring the
   rollback complete.

**Recommended before the next release cycle:** adopt content-hashed or versioned
filenames for the shared `.js`/`.css` files (e.g., a simple pre-deploy script that
appends a short git-commit-hash query string) so aggressive CDN caching becomes safe
and rollback becomes "point at the previous hash" rather than "re-upload everything."
Not implemented in this pass — flagged as a real, scoped improvement, not silently
assumed solved.

<<<<<<< HEAD
## Deployment target compatibility

| Target | Compatibility | Notes |
|---|---|---|
| **GitHub** | ✅ Ready | Push the repository as-is. `.github/workflows/ci.yml` runs on every push/PR automatically. |
| **Vercel** | ✅ Ready | `vercel.json` (added in v1.1.1) sets cache headers matching this document's §"Caching" strategy — `no-cache` on every `.html` page, moderate caching on `.js`/`.css`. No build command needed; Vercel serves the repository root as static files automatically. |
| **Hostinger** (or any shared/Apache hosting) | ✅ Ready | Upload the repository root via FTP/File Manager as-is. No `.htaccess` is required for basic operation (every page is a real, directly-addressable `.html` file — there's no client-side routing to redirect). |
| **Supabase** | ✅ Ready, config required | See `supabase-production-checklist.md`. As of v1.1.1, Supabase configuration is centralized in `supabase-config.js` (see `modules.md`'s load-order section) — set `window.SMARTTIME_SUPABASE_URL`/`KEY` once per page via the config injection pattern above; every service file reads from that single source. |
| **Stripe** | ✅ Ready, config required | See `billing.md`. Requires deploying the three Edge Functions and setting `window.SMARTTIME_STRIPE_PUBLISHABLE_KEY` alongside the Supabase config. |

=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
## CI/CD foundation

See `.github/workflows/ci.yml` (added in this pass) for the automated test-on-push
foundation. It currently runs the unit test suite (`npm test` — see `testing.md`)
on every push and pull request. It does **not** yet perform an automatic deploy —
that requires choosing a specific host's deploy action (Netlify/Vercel/AWS each has
its own), which is a real decision for whoever owns hosting, not something to guess
here. The workflow is structured so adding a deploy step later is a small addition
(uncomment/fill in the commented `deploy` job stub), not a redesign.

### Recommended environment protection (once a deploy job is added)

- Require the `test` job to pass before any `deploy` job runs (dependency already
  expressed in the workflow via `needs: test`).
- Use your CI provider's environment protection rules (GitHub Environments, for
  example) to require manual approval before deploying to the `production`
  environment specifically, while allowing `staging` to auto-deploy on every merge
  to `main`.
