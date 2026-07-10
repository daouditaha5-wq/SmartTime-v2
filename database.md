# SmartTime — Database Reference

> New document (see note in `architecture.md`). Covers the full schema across every
> module, with emphasis on the 14 tables the Workforce Policies Engine adds.

All tables live in a single Supabase/Postgres schema (`supabase_schema.sql`), built up
incrementally across modules. Every business table carries a `company_id` for
multi-tenant isolation, enforced by Row Level Security — see §3.

## 1. Table inventory by module

| Module | Tables |
|---|---|
<<<<<<< HEAD
| **Identity** | `profiles` (auth.users → profiles, added with the Authentication module) |
=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
| Multi-Tenant | `companies`, `company_users`, `locations`, `invitations`, `role_permissions`, `organization_settings`, `audit_logs` |
| Attendance / Scheduling (pre-existing, extended with `company_id`) | `employees`, `shifts`, `attendance_sessions`, `leave_requests` |
| Notifications | `notifications`, `notification_preferences`, `announcements`, `notification_templates`, `notification_logs`, `user_devices` |
| Analytics | `analytics_events`, `reports`, `insight_logs`, `performance_metrics` |
<<<<<<< HEAD
| Workforce Policies | `workforce_policies`, `policy_versions`, `policy_audit_logs`, `holiday_calendar`, `holiday_locations`, `employee_exceptions`, `geofences`, `break_policies`, `overtime_rules`, `clock_rules`, `gps_rules`, `nfc_rules`, `timeoff_policies`, `compliance_profiles` |
| Production/Security | `security_events`, `system_logs` |
| **SaaS Business Layer (this module)** | `plans`, `subscriptions`, `billing_customers`, `billing_events`, `payment_methods`, `invoices`, `email_queue`, `subscription_usage`, `trial_history` |

> **Table reuse, not duplication:** this module's own brief listed
> `company_invitations`/`employee_invitations` as tables to add. Both already exist
> as the single `invitations` table (Multi-Tenant module) — `invitationService.js`
> distinguishes manager vs. employee invites by `org_role`, not by a separate table.
> See `billing.md` for the same reuse discipline applied to Stripe's customer/payment
> data.
=======
| **Workforce Policies (this module)** | `workforce_policies`, `policy_versions`, `policy_audit_logs`, `holiday_calendar`, `holiday_locations`, `employee_exceptions`, `geofences`, `break_policies`, `overtime_rules`, `clock_rules`, `gps_rules`, `nfc_rules`, `timeoff_policies`, `compliance_profiles` |
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305

## 2. Workforce Policies tables — design notes

**`workforce_policies` is the single source of truth**, not four separate tables for
the four inheritance levels. One row per `(level, scope_id)` pair, with a `payload`
JSONB column holding whatever partial policy object that level overrides. This exists
because `policyInheritance.js`'s merge algorithm is level-agnostic — it doesn't care
*which* table a level's data came from, so giving each level its own table would only
duplicate the merge logic four times in SQL for no benefit.

```sql
-- Example rows:
level='platform', company_id=null, scope_id=null,  payload={"workingHours":{"dailyExpectedHours":8, ...}, ...}
level='company',   company_id='co_default', scope_id='co_default', payload={"overtime":{"dailyThresholdHours":9}}
level='location',  company_id='co_default', scope_id='loc_main',   payload={"gps":{"geofenceRadiusMeters":75}}
```

**`break_policies` / `overtime_rules` / `clock_rules` / `gps_rules` / `nfc_rules` /
`timeoff_policies` / `compliance_profiles` are denormalized read models**, one row per
company, flattening the relevant slice of the resolved (post-inheritance) policy into
real columns. They exist for reporting convenience (`SELECT AVG(daily_threshold_hours)
FROM overtime_rules` is a much simpler query than unpacking JSONB across every
company) — the JSONB `workforce_policies.payload` remains the actual source of truth
the app reads and writes; these tables are kept in sync at write time, not read from
by the client app itself.

**`holiday_calendar` + `holiday_locations`** are split so one national holiday (e.g.
"Canada Day") can be scoped to specific locations independently, without duplicating
the holiday's name/date/pay-eligibility across rows — `holiday_locations` is a pure
join table.

**`employee_exceptions`** is deliberately distinct from
`workforce_policies(level='employee')`: the latter holds the *override values*, this
table holds the *human-readable reason and time window* for why an exception exists
(e.g. a medical accommodation with a start/end date) — audit and compliance context
that a raw policy diff wouldn't capture.

## 3. Row Level Security summary

Every new table's RLS policy follows one of two shapes:

1. **Company-scoped, permission-gated** (`workforce_policies`, `holiday_calendar`,
   `employee_exceptions`, `geofences`): readable by any member of the company, writable
   only by roles with the `manage_roles` or `manage_locations` permission (from the
   RBAC matrix the Multi-Tenant module already defines).
2. **Company-scoped, any member can write** (the seven denormalized read-model
   tables): since they're kept in sync automatically rather than hand-edited, the
   write policy is simply "you belong to this company," and the actual gatekeeping
   happens one level up, in `workforce_policies`'s own write policy.

`auth_company_ids()` and `auth_has_permission()` — the two helper functions every
policy in this schema calls — are defined once, in the Multi-Tenant module's portion
of `supabase_schema.sql`, and reused verbatim here. No new helper functions were
needed for this module.

## 4. Local-storage key reference (client-side mirror)

| Key pattern | Table it mirrors |
|---|---|
| `st6_policy_platform` | `workforce_policies` (level='platform') |
| `st6_policy_company_<id>` | `workforce_policies` (level='company') |
| `st6_policy_location_<id>` | `workforce_policies` (level='location') |
| `st6_policy_employee_<id>` | `workforce_policies` (level='employee') |
| `st6_policy_versions_<scopeKey>` | `policy_versions` |
| `st6_policy_audit_<companyId>` | `policy_audit_logs` |
| `st6_holiday_calendar` | `holiday_calendar` + `holiday_locations` |
| `st6_geofences` | `geofences` |

`st6_*` is this module's namespace — zero collision with `st2_*` (Attendance/
Scheduling), `st3_*` (Multi-Tenant), `st4_*` (Notifications), `st5_*` (Analytics).
