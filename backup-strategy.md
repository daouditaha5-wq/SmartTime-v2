# SmartTime — Backup & Recovery Plan

## What needs backing up

Once a real Supabase project is connected (see `security.md` §2.1 — not yet the case
in this environment), **the Supabase Postgres database is the single source of
truth** for any company that has real data in it. The client's localStorage mirror
is explicitly a cache/offline-buffer, not a backup — it's per-browser, per-device,
and cleared by the user at will.

## Supabase's built-in backup capabilities

Supabase (on paid plans) provides:
- **Point-in-time recovery (PITR)** — continuous WAL archiving, restore to any point
  within the retention window (7–28 days depending on plan).
- **Daily automated backups** — full snapshots, retained per plan tier.

**Action required before production launch:** confirm the target Supabase plan
includes PITR (the free tier does not) and set the retention window deliberately
based on the business's actual recovery-point objective — not just accepting the
default.

## Recovery process

### Scenario: accidental data deletion (e.g., a company's employees table wiped by a bug)
1. Identify the exact timestamp before the deletion (cross-reference
   `policy_audit_logs`/`audit_logs` for the last known-good state if available).
2. Use Supabase's PITR to restore to a **new** database instance at that timestamp —
   never restore-in-place over the live production database first.
3. Export only the affected table(s)/rows from the restored instance.
4. Re-insert into production, verifying `company_id` and foreign key integrity before
   and after.
5. Document the incident per `incident-response.md`.

### Scenario: full database loss
1. Restore the most recent daily backup to a new Supabase project.
2. Re-point `SMARTTIME_SUPABASE_URL`/`SMARTTIME_SUPABASE_KEY` (see `deployment.md`) at
   the restored project.
3. Re-run `supabase_schema.sql`'s RLS/policy sections if the backup predates a schema
   migration that hasn't been re-applied (a full daily backup should include schema,
   but verify — this is exactly the kind of assumption a real recovery drill catches).
4. Confirm RLS is still enabled on every table post-restore (see `deployment.md`'s
   verification query) before pointing any real traffic at the restored instance.

## Local-only mode data (no Supabase configured)

For any deployment running in local-only mode (no Supabase project connected —
the default, zero-config state every module was built to support), **there is no
backup mechanism at all**. All data lives in one browser's localStorage. This is
correct and expected for a demo/evaluation deployment, but must never be the
configuration for real company data — this is the single clearest signal that a
SmartTime deployment is not production-ready: if `window.SMARTTIME_SUPABASE_URL` is
unset, there is nothing to back up because there is nothing durable.

## Business continuity

- **RPO (Recovery Point Objective)**: target no more than 24 hours of data loss in a
  worst-case scenario — met by daily automated backups; tightened to near-zero with
  PITR enabled.
- **RTO (Recovery Time Objective)**: since SmartTime's frontend is static files with
  no server-side state, restoring service after a database recovery is as fast as
  re-pointing the config injection (§`deployment.md`) at the restored project —
  minutes, not hours, once the database itself is restored.
- **Testing the plan**: a real backup is only as good as the last time it was
  restored and verified. Schedule a periodic (quarterly, minimum) restore drill
  against a throwaway Supabase project, following the "Scenario: full database loss"
  steps above, and confirm the checklist in `deployment.md` still passes against the
  restored instance.

## What this document does not cover

Client-device data (localStorage) is explicitly out of scope for backup — it's a
cache, not a system of record, once Supabase is connected. If a real requirement
emerges for offline-first data durability beyond the existing offline-punch-queue
pattern (`st_offline_queue` in `employee.html`), that's a new feature requiring its
own design, not a backup-strategy gap.
