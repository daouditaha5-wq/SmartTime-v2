# SmartTime — Supabase Production Checklist

## Project separation

- [ ] A dedicated **production** Supabase project exists, separate from any
      development/staging project. Never point `smarttime.ca` at a project that also
      receives test data.
- [ ] Project region chosen close to the primary customer base (affects latency, not
      correctness — no SmartTime-specific requirement here).

## Database schema

- [ ] `supabase_schema.sql` applied in full, in order (it's written as one
      sequential file — table creation, then `alter table ... add column
      company_id`, then RLS, in that order; running out of order will fail on
      foreign-key references to not-yet-created tables).
- [ ] Confirm all 33 tables exist: `select count(*) from information_schema.tables
      where table_schema='public';` should return 33 (or more, if you've since
      added your own).
- [ ] Confirm RLS is enabled everywhere:
      ```sql
      select tablename from pg_tables
      where schemaname='public' and rowsecurity=false;
      ```
      **This query must return zero rows.** If it returns any table name, RLS was
      not enabled on it — do not proceed until it returns empty.
- [ ] Confirm no policy uses `using (true)` or `with check (true)` outside the two
      intentional cases documented in `security.md` §1.2/§6 (`security_events` and
      `system_logs` inserts, which are deliberately open to pre-auth/anonymous
      writes by design):
      ```sql
      select schemaname, tablename, policyname, qual, with_check
      from pg_policies
      where schemaname='public' and (qual='true' or with_check='true');
      ```

## Migrations

- [ ] No formal migration tool is used (this schema is a single SQL file, applied
      once). If you evolve the schema after this launch, adopt `supabase migration
      new` going forward rather than continuing to hand-edit
      `supabase_schema.sql` directly — mixing both approaches risks drift between
      what's documented and what's actually deployed.

## Authentication settings

- [ ] Supabase Auth is the actual authentication mechanism — **not yet true today**
      (see `security.md` §2.1). This checklist item cannot be marked complete until
      `login.html`'s demo credential array is replaced with real
      `supabase.auth.signInWithPassword()` calls.
- [ ] Site URL set to `https://smarttime.ca` in Supabase Auth settings.
- [ ] Redirect URLs allowlist includes `https://smarttime.ca/login.html` (and any
      other page real auth redirects to) — and explicitly does **not** include any
      the old `.io` domain, `localhost`, or staging URLs in the production project.
- [ ] Email templates (confirmation, password reset) customized with SmartTime
      branding, once email auth is wired — currently using Supabase defaults is fine
      for initial launch but should be revisited.
- [ ] Session/JWT expiry configured deliberately (Supabase default is 1 hour access
      token + refresh token) — decide if this matches the 8h/30d session pattern
      the client currently expects from `st_session.expiresAt`, and reconcile the
      two once real auth replaces the demo session-writing logic.

## Storage policies

- [ ] No Storage buckets exist or are needed for the current feature set (see
      `production-architecture.md` §6). Nothing to configure here for this launch.

## Email configuration

- [ ] Not yet applicable — no module sends real email (Notification module's email
      channel logs `queued_no_provider`; see `NOTIFICATION_SYSTEM_ARCHITECTURE.md`
      §8). Configure only once a real email requirement (password reset, invite
      emails) is implemented.

## Redirect URLs (full list to allowlist in production)

```
https://smarttime.ca/login.html
https://smarttime.ca/app.html
https://smarttime.ca/employee.html
https://smarttime.ca/organization.html
```

## API configuration

- [ ] Confirm the anon key's default row limit / rate limit settings match expected
      production load (Supabase's default `db-settings` are fine for initial launch
      at small scale; revisit under real usage).
- [ ] Realtime enabled specifically on the `notifications` table (Database →
      Replication) — required for `realtimeService.js`'s cross-device delivery to
      function; without this, notifications still work but only via the cross-tab
      `storage`-event transport (see `NOTIFICATION_SYSTEM_ARCHITECTURE.md` §5),
      which does not reach a different device or browser.

## Before allowing the first real company signup

- [ ] Every item above checked.
- [ ] A restore drill performed against this exact project (see
      `backup-strategy.md`) — confirming backups work is more urgent for a
      production project than for a staging one.
- [ ] `launch-checklist.md` fully reviewed.
