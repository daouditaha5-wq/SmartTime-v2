-- ══════════════════════════════════════════════════════════════════
-- SmartTime — Multi-Tenant Supabase Schema
-- ══════════════════════════════════════════════════════════════════
-- This schema is the live target for the dual-write service layers
-- already implemented in app.html (sbSync/sbClient) and
-- organization.html (sb2Sync/sb2Client). Both write to localStorage
-- first (so the app keeps working with zero config) and mirror to
-- these tables automatically the moment SMARTTIME_SUPABASE_URL and
-- SMARTTIME_SUPABASE_KEY are set and this schema is applied.
--
-- No live Supabase project is connected in this environment — running
-- this file against a real project is what activates sync end-to-end.
-- ══════════════════════════════════════════════════════════════════

-- ─── EXTENSIONS ────────────────────────────────────────────────────
create extension if not exists "pgcrypto";

-- ══════════════════════════════════════════════════════════════════
-- 0. IDENTITY: auth.users → profiles → organizations → employees
-- ══════════════════════════════════════════════════════════════════
-- `profiles` is the root of SmartTime's identity chain, one row per
-- Supabase Auth user, created automatically the moment they sign up —
-- never written to by client code directly. `company_users` (§1 below,
-- part of the pre-existing Multi-Tenant schema) is the "organizations"
-- link in that chain — it is NOT duplicated under a second name here;
-- see authentication.md §"Identity model" for the full chain diagram.

create table if not exists profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text,
  avatar_url  text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

alter table profiles enable row level security;

<<<<<<< HEAD
-- A user can always read/update their own profile. Reading OTHER
-- users' profiles is scoped through shared company membership (so a
-- teammate's name/avatar can be shown in the UI) rather than left
-- fully open — this mirrors how every other cross-tenant read in this
-- schema works: never `using (true)`, always scoped to an actual
-- relationship.
create policy profiles_select_own on profiles for select
  using (id = auth.uid());
create policy profiles_select_teammates on profiles for select
  using (exists (
    select 1 from company_users cu1
    join company_users cu2 on cu1.company_id = cu2.company_id
    where cu1.user_id = auth.uid() and cu2.user_id = profiles.id
  ));
create policy profiles_update_own on profiles for update
  using (id = auth.uid());

=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
-- Standard Supabase Auth pattern: a trigger on auth.users creates the
-- matching profiles row automatically, so client code never needs a
-- separate "create my profile" step after signup — one less place
-- for that step to be forgotten or to race against the first login.
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

create index if not exists idx_profiles_email on profiles(email);

-- company_users.user_id — added here as a forward reference so §1's
-- table definition (unchanged from the Multi-Tenant module) can now
-- be backed by a real auth.users foreign key. This is additive: the
-- column already existed in the original schema as
-- `user_id uuid references auth.users(id)`; nothing about that
-- definition changes. This comment exists purely to make the link
-- explicit for anyone reading the schema top-to-bottom.

-- ══════════════════════════════════════════════════════════════════
-- 1. CORE MULTI-TENANT TABLES
-- ══════════════════════════════════════════════════════════════════

create table if not exists companies (
  id                  text primary key,                 -- matches client-generated id (co_xxx)
  name                text not null,
  logo_initials       text,
  industry            text,
  employee_count_band text,
  country             text,
  province            text,
  timezone            text default 'America/Toronto',
  currency            text default 'CAD',
  language            text default 'en',
  payroll_week_start  text default 'monday',
  business_open       time,
  business_close      time,
  plan                text default 'starter' check (plan in ('starter','business','enterprise')),
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);

-- company_users = membership + org role + which locations a person belongs to.
-- This is the join table that makes "one login, many companies" possible
-- (the Company Switcher reads this to know which workspaces a user can see).
create table if not exists company_users (
  id             text primary key,
  company_id     text not null references companies(id) on delete cascade,
  user_id        uuid references auth.users(id) on delete set null, -- Supabase Auth user
  email          text not null,
  name           text,
  org_role       text not null check (org_role in (
                   'platform_super_admin','company_owner','hr_administrator',
                   'regional_manager','store_manager','supervisor','employee'
                 )),
  status         text default 'active' check (status in ('active','suspended')),
  location_ids   text[] default '{}',
  joined_at      timestamptz default now(),
  unique(company_id, email)
);
<<<<<<< HEAD
=======
-- ══════════════════════════════════════════════════════════════════
-- PROFILE POLICIES
-- Moved here because they depend on company_users
-- ══════════════════════════════════════════════════════════════════

create policy profiles_select_own 
on profiles 
for select
using (id = auth.uid());


create policy profiles_select_teammates 
on profiles 
for select
using (
  exists (
    select 1
    from company_users cu1
    join company_users cu2 
      on cu1.company_id = cu2.company_id
    where cu1.user_id = auth.uid()
      and cu2.user_id = profiles.id
  )
);


create policy profiles_update_own 
on profiles 
for update
using (id = auth.uid());
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305

create table if not exists locations (
  id           text primary key,
  company_id   text not null references companies(id) on delete cascade,
  name         text not null,
  address      text,
  lat          numeric,
  lng          numeric,
  timezone     text default 'America/Toronto',
  nfc_tags     text[] default '{}',
  manager_id   text references company_users(id) on delete set null,
  employee_ids text[] default '{}',
  status       text default 'active' check (status in ('active','inactive')),
  created_at   timestamptz default now()
);

create table if not exists invitations (
  id           text primary key,
  company_id   text not null references companies(id) on delete cascade,
  email        text not null,
  org_role     text not null,
  location_id  text references locations(id) on delete set null,
  status       text default 'pending' check (status in ('pending','accepted','cancelled','expired')),
  sent_at      timestamptz default now(),
  expires_at   timestamptz not null,
  accepted_at  timestamptz
);

-- Centralized permission matrix: one row per (company, role, permission).
-- Mirrors the client-side defaultPermissionMatrix() shape, stored relationally
-- so it can be queried directly by RLS policies (see below) instead of trusting
-- a JSON blob supplied by the client.
create table if not exists role_permissions (
  id             uuid primary key default gen_random_uuid(),
  company_id     text not null references companies(id) on delete cascade,
  org_role       text not null,
  permission_key text not null,
  allowed        boolean not null default false,
  updated_at     timestamptz default now(),
  unique(company_id, org_role, permission_key)
);

create table if not exists organization_settings (
  company_id text primary key references companies(id) on delete cascade,
  settings   jsonb not null default '{}',              -- { general:{}, attendance:{}, scheduling:{}, ... }
  updated_at timestamptz default now()
);

create table if not exists audit_logs (
  id         uuid primary key default gen_random_uuid(),
  company_id text not null references companies(id) on delete cascade,
  action     text not null,
  detail     text,
  by_name    text,
  by_user_id uuid references auth.users(id),
  at         timestamptz default now()
);

-- ══════════════════════════════════════════════════════════════════
-- 2. company_id ADDED TO EXISTING BUSINESS TABLES
-- ══════════════════════════════════════════════════════════════════
-- These match the tables already synced by app.html's Supabase layer
-- (employees, shifts, attendance_sessions, leave_requests). Adding
-- company_id is additive — existing rows default to the seeded
-- "co_default" workspace so nothing currently working breaks.
--
-- FIX (final project assembly verification): these four tables were
-- previously only ever ALTERed in this file, never CREATEd — meaning
-- applying this schema to a brand-new Supabase project would silently
-- no-op the `alter table if exists` lines (no such table yet) and then
-- hard-fail on the very next `alter table employees alter column ...
-- set not null` a few lines down, which has no `if exists` guard.
-- Adding the real CREATE TABLE statements here, matching the exact
-- field shapes app.html's/employee.html's own DB layer already writes
-- (K.EMP/K.SHIFTS/K.SESS/K.LEAVE in app.html), closes that gap.

create table if not exists employees (
  id           text primary key,
  name         text not null,
  email        text,
  phone        text,
  hire_date    date,
  department   text,
  position     text,
  role         text default 'employee' check (role in ('admin','manager','employee')),
  status       text default 'active' check (status in ('active','archived')),
  qr_code_id   text,
  nfc_id       text,
  location     text,
  hourly_rate  numeric default 0,
  created_at   timestamptz default now()
);

create table if not exists shifts (
  id                text primary key,
  employee_id       text references employees(id) on delete cascade,
  employee_name     text,
  department        text,
  date              date not null,
  start_time        text not null,
  end_time          text not null,
  break_duration    int default 0,
  location          text,
  status            text default 'scheduled' check (status in ('draft','scheduled','published','confirmed','changed','canceled')),
  notes             text,
  organization_id   text,
  created_by        text,
  created_at        timestamptz default now()
);

create table if not exists attendance_sessions (
  id                    text primary key,
  session_id            text,
  employee_id           text references employees(id) on delete cascade,
  employee_name         text,
  punch_in_time         timestamptz not null,
  punch_out_time        timestamptz,
  total_worked_hours    numeric,
  status                text default 'IN' check (status in ('IN','OUT')),
  station_id            text,
  lat                   numeric,
  lng                   numeric,
  total_break_ms        bigint default 0,
  corrected_by          text,
  corrected_at          timestamptz,
  correction_reason     text,
  created_at            timestamptz default now()
);

create table if not exists leave_requests (
  id                text primary key,
  employee_id       text references employees(id) on delete cascade,
  employee_name     text,
  type              text check (type in ('vacation','sick','personal','unpaid','emergency','parental')),
  start_date        date not null,
  end_date          date not null,
  reason            text,
  status            text default 'pending' check (status in ('pending','approved','rejected')),
  manager_comment   text,
  reviewed_by       text,
  reviewed_at       timestamptz,
  created_at        timestamptz default now()
);

create index if not exists idx_shifts_employee_date on shifts(employee_id, date);
create index if not exists idx_attendance_employee on attendance_sessions(employee_id, punch_in_time);
create index if not exists idx_leave_employee on leave_requests(employee_id);

alter table if exists employees            add column if not exists company_id text references companies(id);
alter table if exists shifts               add column if not exists company_id text references companies(id);
alter table if exists attendance_sessions  add column if not exists company_id text references companies(id);
alter table if exists leave_requests       add column if not exists company_id text references companies(id);

update employees           set company_id = 'co_default' where company_id is null;
update shifts               set company_id = 'co_default' where company_id is null;
update attendance_sessions  set company_id = 'co_default' where company_id is null;
update leave_requests       set company_id = 'co_default' where company_id is null;

alter table employees            alter column company_id set not null;
alter table shifts                alter column company_id set not null;
alter table attendance_sessions   alter column company_id set not null;
alter table leave_requests        alter column company_id set not null;

-- ══════════════════════════════════════════════════════════════════
-- 3. ROW LEVEL SECURITY
-- ══════════════════════════════════════════════════════════════════
-- Strategy: every table is scoped by company_id. A user's set of
-- accessible company_ids comes from their company_users rows (looked
-- up by auth.uid()). This is the single source of truth RLS checks
-- against — never trust a company_id sent by the client.

create or replace function auth_company_ids()
returns text[] language sql stable as $$
  select coalesce(array_agg(company_id), '{}')
  from company_users
  where user_id = auth.uid() and status = 'active';
$$;

create or replace function auth_has_permission(p_company_id text, p_permission text)
returns boolean language sql stable as $$
  select exists (
    select 1
    from company_users cu
    join role_permissions rp
      on rp.company_id = cu.company_id and rp.org_role = cu.org_role
    where cu.user_id = auth.uid()
      and cu.company_id = p_company_id
      and rp.permission_key = p_permission
      and rp.allowed = true
  ) or exists (
    -- Platform Super Admin and Company Owner bypass granular checks
    select 1 from company_users
    where user_id = auth.uid() and company_id = p_company_id
      and org_role in ('platform_super_admin','company_owner')
  );
$$;

alter table companies             enable row level security;
alter table company_users         enable row level security;
alter table locations              enable row level security;
alter table invitations            enable row level security;
alter table role_permissions       enable row level security;
alter table organization_settings  enable row level security;
alter table audit_logs             enable row level security;
alter table employees              enable row level security;
alter table shifts                 enable row level security;
alter table attendance_sessions    enable row level security;
alter table leave_requests         enable row level security;

-- companies: visible only if the user has a membership row for it
create policy companies_select on companies for select
  using (id = any(auth_company_ids()));
create policy companies_update on companies for update
  using (auth_has_permission(id, 'manage_company'));

-- company_users: members can see their own company's roster;
-- only users with invite_users/manage_roles can write.
create policy company_users_select on company_users for select
  using (company_id = any(auth_company_ids()));
create policy company_users_write on company_users for insert
  with check (auth_has_permission(company_id, 'invite_users'));
create policy company_users_update on company_users for update
  using (auth_has_permission(company_id, 'manage_roles'));

-- locations: readable by any company member, writable with manage_locations
create policy locations_select on locations for select
  using (company_id = any(auth_company_ids()));
create policy locations_write on locations for insert
  with check (auth_has_permission(company_id, 'manage_locations'));
create policy locations_update on locations for update
  using (auth_has_permission(company_id, 'manage_locations'));
create policy locations_delete on locations for delete
  using (auth_has_permission(company_id, 'manage_locations'));

-- invitations: readable/writable only by users who can invite
create policy invitations_select on invitations for select
  using (company_id = any(auth_company_ids()));
create policy invitations_write on invitations for insert
  with check (auth_has_permission(company_id, 'invite_users'));
create policy invitations_update on invitations for update
  using (auth_has_permission(company_id, 'invite_users'));

-- role_permissions: readable by all members (UI needs it to adapt),
-- writable only by manage_roles
create policy role_permissions_select on role_permissions for select
  using (company_id = any(auth_company_ids()));
create policy role_permissions_write on role_permissions for all
  using (auth_has_permission(company_id, 'manage_roles'));

-- organization_settings: readable by all members, writable per category
-- permission checks are enforced in the application layer (category-level
-- granularity isn't worth modeling in SQL); table-level write requires
-- being at least a Store Manager equivalent (checked via any true permission)
create policy org_settings_select on organization_settings for select
  using (company_id = any(auth_company_ids()));
create policy org_settings_write on organization_settings for all
  using (auth_has_permission(company_id, 'manage_company'));

-- audit_logs: append-only from the app; readable with view_audit_log
create policy audit_logs_select on audit_logs for select
  using (auth_has_permission(company_id, 'view_audit_log'));
create policy audit_logs_insert on audit_logs for insert
  with check (company_id = any(auth_company_ids()));

-- Business tables: standard "belongs to my company" read policy,
-- writes gated by the matching operational permission
create policy employees_select on employees for select
  using (company_id = any(auth_company_ids()));
create policy employees_write on employees for all
  using (auth_has_permission(company_id, 'invite_users'));

create policy shifts_select on shifts for select
  using (company_id = any(auth_company_ids()));
create policy shifts_write on shifts for all
  using (auth_has_permission(company_id, 'manage_schedule'));

create policy attendance_select on attendance_sessions for select
  using (company_id = any(auth_company_ids()));
create policy attendance_write on attendance_sessions for all
  using (auth_has_permission(company_id, 'edit_attendance'));

create policy leave_select on leave_requests for select
  using (company_id = any(auth_company_ids()));
create policy leave_write on leave_requests for all
  using (auth_has_permission(company_id, 'approve_leave'));

-- ══════════════════════════════════════════════════════════════════
-- 4. INDEXES (query performance at multi-tenant scale)
-- ══════════════════════════════════════════════════════════════════
create index if not exists idx_company_users_company on company_users(company_id);
create index if not exists idx_company_users_user on company_users(user_id);
create index if not exists idx_locations_company on locations(company_id);
create index if not exists idx_invitations_company on invitations(company_id);
create index if not exists idx_invitations_status on invitations(status) where status = 'pending';
create index if not exists idx_audit_company_at on audit_logs(company_id, at desc);
create index if not exists idx_employees_company on employees(company_id);
create index if not exists idx_shifts_company_date on shifts(company_id, date);
create index if not exists idx_attendance_company on attendance_sessions(company_id);
create index if not exists idx_leave_company on leave_requests(company_id);

-- ══════════════════════════════════════════════════════════════════
-- 6. REAL-TIME NOTIFICATION & COMMUNICATION SYSTEM
-- ══════════════════════════════════════════════════════════════════
-- Adds the tables notificationService.js / eventManager.js /
-- realtimeService.js are written to target. Same dual-write contract
-- as the rest of this schema: the client works fully offline against
-- localStorage today, and mirrors here automatically once a live
-- project is connected — no client code changes required.

create table if not exists notifications (
  id              text primary key,                 -- matches client-generated id (ntf_xxx)
  company_id      text not null references companies(id) on delete cascade,
  recipient_email text not null,                     -- resolved against company_users.email
  category        text not null check (category in (
                    'attendance','schedule','timeoff','announcement','security','system'
                  )),
  title           text not null,
  body            text,
  priority        text default 'normal' check (priority in ('low','normal','high')),
  link            text,
  meta            jsonb,
  read            boolean default false,
  created_at      timestamptz default now()
);

create table if not exists notification_preferences (
  id         uuid primary key default gen_random_uuid(),
  user_email text not null,
  company_id text references companies(id) on delete cascade,
  category   text not null check (category in (
               'attendance','schedule','timeoff','announcement','security','system'
             )),
  enabled    boolean default true,
  email      boolean default true,
  push       boolean default true,
  mobile     boolean default true,
  updated_at timestamptz default now(),
  unique(user_email, company_id, category)
);

create table if not exists announcements (
  id               text primary key,
  company_id       text not null references companies(id) on delete cascade,
  title            text not null,
  message          text not null,
  priority         text default 'normal' check (priority in ('low','normal','high')),
  audience_type    text not null check (audience_type in ('all','location','role','specific')),
  audience_location_id text references locations(id) on delete set null,
  audience_role    text,
  audience_emails  text[],
  attachment_name  text,                              -- placeholder: filename only, no storage yet
  expires_at       timestamptz,
  created_by       text,                               -- creator email
  created_at       timestamptz default now()
);

-- Predefined message templates per event type, editable per company
-- (falls back to the client-side EventMgr.HANDLERS defaults if absent).
create table if not exists notification_templates (
  id          uuid primary key default gen_random_uuid(),
  company_id  text references companies(id) on delete cascade, -- null = platform-wide default
  event_type  text not null,                          -- e.g. 'PUNCH_IN', 'SHIFT_REMINDER'
  category    text not null,
  title_template text not null,                        -- supports {{placeholders}}
  body_template   text not null,
  default_priority text default 'normal',
  unique(company_id, event_type)
);

-- One row per delivery attempt per channel — lets support/ops answer
-- "did this notification actually reach the user" per channel.
create table if not exists notification_logs (
  id              uuid primary key default gen_random_uuid(),
  notification_id text references notifications(id) on delete cascade,
  channel         text not null check (channel in ('in_app','email','push','mobile','sms')),
  status          text not null check (status in ('delivered','queued_no_provider','skipped_preference','failed')),
  at              timestamptz default now()
);

-- Registered devices per user, for push notification targeting once a
-- real push provider (FCM/APNs/web-push) is connected.
create table if not exists user_devices (
  id             uuid primary key default gen_random_uuid(),
  user_email     text not null,
  platform       text not null check (platform in ('ios','android','web')),
  push_token     text,                                 -- null until a real provider issues one
  registered_at  timestamptz default now(),
  last_seen_at   timestamptz default now(),
  unique(user_email, platform)
);

alter table notifications             enable row level security;
alter table notification_preferences  enable row level security;
alter table announcements             enable row level security;
alter table notification_templates    enable row level security;
alter table notification_logs         enable row level security;
alter table user_devices              enable row level security;

-- notifications: a user only ever sees rows addressed to their own
-- email, inside a company they belong to — the two-part guarantee
-- required by section 10 (Security) of this module's brief.
create policy notifications_select on notifications for select
  using (
    company_id = any(auth_company_ids())
    and recipient_email = (select email from company_users where user_id = auth.uid() and company_id = notifications.company_id limit 1)
  );
create policy notifications_insert on notifications for insert
  with check (company_id = any(auth_company_ids()));
create policy notifications_update on notifications for update
  using (
    company_id = any(auth_company_ids())
    and recipient_email = (select email from company_users where user_id = auth.uid() and company_id = notifications.company_id limit 1)
  );

-- preferences: only the owning user can read/write their own settings
create policy notification_prefs_all on notification_preferences for all
  using (user_email = (select email from company_users where user_id = auth.uid() and company_id = notification_preferences.company_id limit 1));

-- announcements: readable by the company, writable by invite_users-equivalent roles
create policy announcements_select on announcements for select
  using (company_id = any(auth_company_ids()));
create policy announcements_write on announcements for insert
  with check (auth_has_permission(company_id, 'invite_users'));

-- templates: readable by the company (plus platform-wide null-company rows), writable by manage_roles
create policy templates_select on notification_templates for select
  using (company_id is null or company_id = any(auth_company_ids()));
create policy templates_write on notification_templates for all
  using (company_id = any(auth_company_ids()) and auth_has_permission(company_id, 'manage_roles'));

-- logs: readable only through the parent notification's own visibility rule.
-- SECURITY FIX (production audit): the original version of this policy only
-- checked that *some* notification with this id existed anywhere in the
-- system — not that it belonged to the caller's company. That's a
-- cross-tenant read: any authenticated user could read any other
-- company's notification logs by id. Corrected to require company
-- membership via the joined notification row.
create policy logs_select on notification_logs for select
  using (exists (
    select 1 from notifications n
    where n.id = notification_logs.notification_id
      and n.company_id = any(auth_company_ids())
  ));
create policy logs_insert on notification_logs for insert
  with check (exists (
    select 1 from notifications n
    where n.id = notification_logs.notification_id
      and n.company_id = any(auth_company_ids())
  ));

-- devices: a user manages only their own device registrations
create policy devices_all on user_devices for all
  using (user_email = (select email from company_users where user_id = auth.uid() limit 1));

-- ── DATABASE TRIGGER: auto-log delivery on insert ──────────────────
-- Mirrors what notificationService.js already does client-side
-- (logDelivery on create), so server-inserted notifications (e.g. from
-- a future Edge Function cron) get the same audit trail for free.
create or replace function notifications_log_on_insert()
returns trigger language plpgsql as $$
begin
  insert into notification_logs(notification_id, channel, status)
  values (new.id, 'in_app', 'delivered');
  return new;
end;
$$;
drop trigger if exists trg_notifications_log on notifications;
create trigger trg_notifications_log
  after insert on notifications
  for each row execute function notifications_log_on_insert();

create index if not exists idx_notifications_recipient on notifications(company_id, recipient_email, read);
create index if not exists idx_notifications_created on notifications(created_at desc);
create index if not exists idx_announcements_company on announcements(company_id);
create index if not exists idx_logs_notification on notification_logs(notification_id);
create index if not exists idx_devices_email on user_devices(user_email);

-- ══════════════════════════════════════════════════════════════════
-- 8. ANALYTICS & WORKFORCE INTELLIGENCE
-- ══════════════════════════════════════════════════════════════════
-- Targets for analyticsService.js / reportsService.js / insightEngine.js.
-- Same dual-write contract as the rest of this schema.

-- Lightweight usage/event log for the analytics module itself
-- (e.g. "report generated", "insight panel viewed") — distinct from
-- attendance/schedule events, which already have their own tables.
create table if not exists analytics_events (
  id          text primary key,
  company_id  text not null references companies(id) on delete cascade,
  event_type  text not null,
  detail      text,
  employee_id text references employees(id) on delete set null,
  location_id text references locations(id) on delete set null,
  at          timestamptz default now()
);

-- One row per generated report — an audit trail of who pulled what,
-- when, and over which date range. The report's actual rows are
-- computed on demand from the source tables (attendance/shifts/leave),
-- not duplicated here.
create table if not exists reports (
  id           text primary key,
  company_id   text not null references companies(id) on delete cascade,
  report_type  text not null check (report_type in ('attendance','hours','schedule','timeoff')),
  start_date   date not null,
  end_date     date not null,
  generated_by text,                                  -- user email
  generated_at timestamptz default now()
);

-- Every insight InsightEngine.runAll() produces gets logged here —
-- this is what makes historical insight trends possible, and it's
-- also the training/eval data a future AI layer would want.
create table if not exists insight_logs (
  id          text primary key,
  company_id  text not null references companies(id) on delete cascade,
  rule_name   text not null,                           -- which rule produced it (or 'ai_*' later)
  category    text not null check (category in ('attendance','schedule','timeoff','productivity','security')),
  severity    text not null check (severity in ('critical','warning','positive')),
  title       text not null,
  detail      text,
  metric      jsonb,                                    -- the raw numbers behind the insight
  created_at  timestamptz default now()
);

-- Daily performance snapshots per company — powers trend comparisons
-- ("attendance decreased 8% this month") without recomputing history
-- from raw attendance rows every time.
create table if not exists performance_metrics (
  id                 text primary key,
  company_id         text not null references companies(id) on delete cascade,
  metric_date        date not null,
  attendance_rate    numeric,
  late_arrival_rate  numeric,
  total_hours        numeric,
  overtime_hours     numeric,
  captured_at        timestamptz default now(),
  unique(company_id, metric_date)
);

alter table analytics_events    enable row level security;
alter table reports             enable row level security;
alter table insight_logs        enable row level security;
alter table performance_metrics enable row level security;

-- All four: readable by anyone in the company with view_analytics,
-- writable by the app itself (insert-only from the client's point of
-- view — nothing here is user-editable after creation).
create policy analytics_events_select on analytics_events for select
  using (auth_has_permission(company_id, 'view_analytics'));
create policy analytics_events_insert on analytics_events for insert
  with check (company_id = any(auth_company_ids()));

create policy reports_select on reports for select
  using (auth_has_permission(company_id, 'view_analytics'));
create policy reports_insert on reports for insert
  with check (company_id = any(auth_company_ids()));

create policy insight_logs_select on insight_logs for select
  using (auth_has_permission(company_id, 'view_analytics'));
create policy insight_logs_insert on insight_logs for insert
  with check (company_id = any(auth_company_ids()));

create policy performance_metrics_select on performance_metrics for select
  using (auth_has_permission(company_id, 'view_analytics'));
create policy performance_metrics_write on performance_metrics for all
  using (company_id = any(auth_company_ids()));

create index if not exists idx_analytics_events_company on analytics_events(company_id, at desc);
create index if not exists idx_reports_company on reports(company_id, generated_at desc);
create index if not exists idx_insight_logs_company on insight_logs(company_id, created_at desc);
create index if not exists idx_perf_metrics_company_date on performance_metrics(company_id, metric_date desc);

-- ══════════════════════════════════════════════════════════════════
-- 9. WORKFORCE POLICIES ENGINE
-- ══════════════════════════════════════════════════════════════════
-- Targets for policyService.js / policyEngine.js / holidayService.js /
-- geofenceService.js. The inheritance cascade (platform → company →
-- location → employee) is modeled as ONE table with a `level` column
-- rather than four separate tables — this is what lets
-- policyInheritance.js's resolve() function be a single generic query
-- pattern instead of four near-identical ones, and it's what the
-- brief's "no duplicated logic" principle means at the schema level.

create table if not exists workforce_policies (
  id           uuid primary key default gen_random_uuid(),
  storage_key  text unique not null,                    -- mirrors the client's st6_policy_<level>_<id> key
  level        text check (level in ('platform','company','location','employee')),
  company_id   text references companies(id) on delete cascade, -- null only for level='platform'
  scope_id     text,                                     -- the company/location/employee id this override applies to
  payload      jsonb not null,                            -- the partial policy object at this level
  updated_at   timestamptz default now()
);

create table if not exists policy_versions (
  id            uuid primary key default gen_random_uuid(),
  policy_id     uuid references workforce_policies(id) on delete cascade,
  storage_key   text not null,
  snapshot      jsonb not null,
  author        text,
  created_at    timestamptz default now()
);

create table if not exists policy_audit_logs (
  id          text primary key,
  company_id  text not null references companies(id) on delete cascade,
  action      text not null,                             -- policy_updated | policy_rollback | policy_override_removed
  level       text,
  scope_id    text,
  author      text,
  summary     text,
  at          timestamptz default now()
);

create table if not exists holiday_calendar (
  id                    text primary key,
  company_id            text not null references companies(id) on delete cascade,
  scope                 text check (scope in ('national','provincial','company','location')),
  location_id           text references locations(id) on delete set null,
  name                  text not null,
  date                  date not null,
  recurring             boolean default false,
  holiday_pay_eligible  boolean default true,
  created_at            timestamptz default now()
);

-- Kept as its own table (rather than folded into holiday_calendar) so
-- a single national holiday can be scoped to multiple locations
-- independently without duplicating the holiday row itself.
create table if not exists holiday_locations (
  id           uuid primary key default gen_random_uuid(),
  holiday_id   text references holiday_calendar(id) on delete cascade,
  location_id  text references locations(id) on delete cascade,
  unique(holiday_id, location_id)
);

-- Employee-level policy exceptions — the bottom of the inheritance
-- cascade. Distinct from workforce_policies(level='employee') only in
-- that this table is the human-readable "why" behind an exception
-- (e.g. a medical accommodation), while workforce_policies holds the
-- actual override values.
create table if not exists employee_exceptions (
  id           uuid primary key default gen_random_uuid(),
  employee_id  text references employees(id) on delete cascade,
  company_id   text not null references companies(id) on delete cascade,
  reason       text,
  policy_id    uuid references workforce_policies(id) on delete set null,
  starts_at    date,
  ends_at      date,                                      -- null = indefinite
  created_by   text,
  created_at   timestamptz default now()
);

create table if not exists geofences (
  id             text primary key,
  company_id     text not null references companies(id) on delete cascade,
  location_id    text references locations(id) on delete cascade,
  lat            numeric not null,
  lng            numeric not null,
  radius_meters  numeric not null,
  label          text default 'Primary',
  updated_at     timestamptz default now()
);

-- The following four tables mirror the sub-sections of the policy
-- JSON (breaks/overtime/clock/gps/nfc) as normalized, queryable rows
-- for reporting and cross-company analysis — the live source of truth
-- for the app itself remains the JSONB payload in workforce_policies;
-- these are denormalized read models kept in sync at write time.
create table if not exists break_policies (
  company_id      text primary key references companies(id) on delete cascade,
  paid_allowed    boolean,unpaid_allowed boolean,meal_minutes int,coffee_minutes int,
  mandatory       boolean,auto_deduct boolean,manual_approval boolean,
  min_minutes     int,max_minutes int,reminder_enabled boolean,reminder_after_hours numeric,
  updated_at      timestamptz default now()
);
create table if not exists overtime_rules (
  company_id                 text primary key references companies(id) on delete cascade,
  daily_threshold_hours      numeric,weekly_threshold_hours numeric,
  double_ot_threshold_hours  numeric,weekend_multiplier numeric,holiday_multiplier numeric,
  night_multiplier           numeric,requires_approval boolean,auto_approve boolean,
  max_ot_hours_per_week      numeric,
  updated_at                 timestamptz default now()
);
create table if not exists clock_rules (
  company_id                text primary key references companies(id) on delete cascade,
  early_punch_allowed_min   int,late_punch_tolerance_min int,missed_punch_action text,
  missing_punch_out_hours   numeric,auto_punch_out_enabled boolean,auto_punch_out_after_hours numeric,
  duplicate_prevention_sec  int,allow_manual_corrections boolean,
  updated_at                timestamptz default now()
);
create table if not exists gps_rules (
  company_id                     text primary key references companies(id) on delete cascade,
  gps_required                   boolean,geofence_radius_meters numeric,
  gps_accuracy_threshold_meters  numeric,remote_work_allowed boolean,
  field_employee_mode            boolean,gps_disabled boolean,
  updated_at                     timestamptz default now()
);
create table if not exists nfc_rules (
  company_id                   text primary key references companies(id) on delete cascade,
  multiple_tags_per_location   boolean,tag_expiration_days int,validation_timeout_sec int,
  offline_behavior             text,lost_tag_workflow text,
  updated_at                   timestamptz default now()
);
create table if not exists timeoff_policies (
  id                    uuid primary key default gen_random_uuid(),
  company_id            text not null references companies(id) on delete cascade,
  leave_type            text not null check (leave_type in ('vacation','sick','personal','unpaid','emergency','parental')),
  accrual_days_per_year numeric,max_balance numeric,carry_over_days numeric,requires_approval boolean,
  updated_at            timestamptz default now(),
  unique(company_id, leave_type)
);
create table if not exists compliance_profiles (
  company_id   text primary key references companies(id) on delete cascade,
  country_code text not null,                             -- CA | US | FR | GB | AU | CUSTOM
  profile_id   text,
  updated_at   timestamptz default now()
);

alter table workforce_policies  enable row level security;
alter table policy_versions     enable row level security;
alter table policy_audit_logs   enable row level security;
alter table holiday_calendar    enable row level security;
alter table holiday_locations   enable row level security;
alter table employee_exceptions enable row level security;
alter table geofences           enable row level security;
alter table break_policies      enable row level security;
alter table overtime_rules      enable row level security;
alter table clock_rules         enable row level security;
alter table gps_rules           enable row level security;
alter table nfc_rules           enable row level security;
alter table timeoff_policies    enable row level security;
alter table compliance_profiles enable row level security;

-- Read: any company member. Write: manage_roles (the same permission
-- key the RBAC matrix already uses for "who can change how the
-- organization is configured" — policies are exactly that).
create policy wf_policies_select on workforce_policies for select
  using (company_id is null or company_id = any(auth_company_ids()));
create policy wf_policies_write on workforce_policies for all
  using (company_id = any(auth_company_ids()) and auth_has_permission(company_id, 'manage_roles'));

create policy policy_versions_select on policy_versions for select
  using (exists (
    select 1 from workforce_policies wp
    where wp.id = policy_versions.policy_id
      and (wp.company_id is null or wp.company_id = any(auth_company_ids()))
  ));
create policy policy_versions_insert on policy_versions for insert
  with check (exists (
    select 1 from workforce_policies wp
    where wp.id = policy_versions.policy_id
      and (wp.company_id is null or wp.company_id = any(auth_company_ids()))
  ));

create policy policy_audit_select on policy_audit_logs for select
  using (auth_has_permission(company_id, 'view_audit_log'));
create policy policy_audit_insert on policy_audit_logs for insert
  with check (company_id = any(auth_company_ids()));

create policy holiday_cal_select on holiday_calendar for select
  using (scope = 'national' or company_id = any(auth_company_ids()));
create policy holiday_cal_write on holiday_calendar for all
  using (auth_has_permission(company_id, 'manage_roles'));

-- SECURITY FIX (production audit): the original policies here used
-- `using (true)` — every authenticated user, from any company, could
-- read AND WRITE every row in this table regardless of tenant. This
-- was the most severe finding in the audit (see security.md). Scoped
-- through the parent holiday_calendar row's own company, matching the
-- pattern every other join table in this schema already follows.
create policy holiday_loc_select on holiday_locations for select
  using (exists (
    select 1 from holiday_calendar h
    where h.id = holiday_locations.holiday_id
      and (h.scope = 'national' or h.company_id = any(auth_company_ids()))
  ));
create policy holiday_loc_write on holiday_locations for all
  using (exists (
    select 1 from holiday_calendar h
    where h.id = holiday_locations.holiday_id
      and h.company_id = any(auth_company_ids())
      and auth_has_permission(h.company_id, 'manage_roles')
  ));

create policy emp_exceptions_select on employee_exceptions for select
  using (company_id = any(auth_company_ids()));
create policy emp_exceptions_write on employee_exceptions for all
  using (auth_has_permission(company_id, 'manage_roles'));

create policy geofences_select on geofences for select
  using (company_id = any(auth_company_ids()));
create policy geofences_write on geofences for all
  using (auth_has_permission(company_id, 'manage_locations'));

-- The six normalized read-model tables all share the same rule shape
create policy break_policies_all on break_policies for all using (company_id = any(auth_company_ids()));
create policy overtime_rules_all on overtime_rules for all using (company_id = any(auth_company_ids()));
create policy clock_rules_all on clock_rules for all using (company_id = any(auth_company_ids()));
create policy gps_rules_all on gps_rules for all using (company_id = any(auth_company_ids()));
create policy nfc_rules_all on nfc_rules for all using (company_id = any(auth_company_ids()));
create policy timeoff_policies_all on timeoff_policies for all using (company_id = any(auth_company_ids()));
create policy compliance_profiles_all on compliance_profiles for all using (company_id = any(auth_company_ids()));

create index if not exists idx_wf_policies_company on workforce_policies(company_id);
create index if not exists idx_wf_policies_level_scope on workforce_policies(level, scope_id);
create index if not exists idx_policy_versions_policy on policy_versions(policy_id, created_at desc);
create index if not exists idx_policy_audit_company on policy_audit_logs(company_id, at desc);
create index if not exists idx_holiday_cal_company_date on holiday_calendar(company_id, date);
create index if not exists idx_geofences_location on geofences(location_id);

-- ══════════════════════════════════════════════════════════════════
-- 11. PRODUCTION LOGGING: security_events + system_logs
-- ══════════════════════════════════════════════════════════════════
-- audit_logs (defined in §Multi-Tenant, above) already covers
-- "important user/admin actions" — invites sent, roles changed,
-- locations edited, etc. These two tables are deliberately distinct
-- from it and from each other:
--
--   security_events  — auth & access-control events specifically
--                       (failed logins, permission denials, role
--                       escalation attempts) — the events a security
--                       team would alert on, kept separate from
--                       ordinary business audit trail so they can have
--                       tighter retention/alerting rules later.
--   system_logs       — application-level errors and warnings (the
--                       server/client equivalent of what a Sentry-
--                       style tool would capture), for reliability
--                       engineering, not security review.

create table if not exists security_events (
  id           uuid primary key default gen_random_uuid(),
  company_id   text references companies(id) on delete set null, -- null = pre-auth event (e.g. failed login, unknown company)
  event_type   text not null check (event_type in (
                 'login_failed','login_success','logout','permission_denied',
                 'role_changed','password_reset_requested','session_expired',
                 'suspicious_activity'
               )),
  actor_email  text,                                   -- who the event is about (may not yet be authenticated)
  ip_hash      text,                                    -- hashed, never raw IP — see security.md §"Data Minimization"
  detail       jsonb,
  severity     text default 'info' check (severity in ('info','warning','critical')),
  at           timestamptz default now()
);

create table if not exists system_logs (
  id           uuid primary key default gen_random_uuid(),
  company_id   text references companies(id) on delete set null,
  level        text not null check (level in ('error','warning','info')),
  source       text,                                     -- which module/file raised it, e.g. 'rulesEngine.evaluatePunch'
  message      text not null,
  stack        text,
  context      jsonb,
  at           timestamptz default now()
);

alter table security_events enable row level security;
alter table system_logs     enable row level security;

-- security_events: writable by anyone (including pre-auth — a failed
-- login attempt has no authenticated session to check permissions
-- against); readable only by roles with view_audit_log, and only for
-- their own company's events (rows with company_id = null, i.e.
-- pre-auth events not yet tied to a company, are visible to nobody
-- through the client — those are for server-side / support review only).
create policy security_events_insert on security_events for insert with check (true);
create policy security_events_select on security_events for select
  using (company_id is not null and auth_has_permission(company_id, 'view_audit_log'));

-- system_logs: same shape — client can always report an error, but
-- can only ever read back its own company's error history.
create policy system_logs_insert on system_logs for insert with check (true);
create policy system_logs_select on system_logs for select
  using (company_id is not null and auth_has_permission(company_id, 'view_audit_log'));

create index if not exists idx_security_events_company on security_events(company_id, at desc);
create index if not exists idx_security_events_type on security_events(event_type, at desc);
create index if not exists idx_system_logs_company on system_logs(company_id, at desc);
create index if not exists idx_system_logs_level on system_logs(level, at desc);

-- ══════════════════════════════════════════════════════════════════
-- 12. SEED (mirrors the client-side demo data for a fresh project)
-- ══════════════════════════════════════════════════════════════════
<<<<<<< HEAD
-- ══════════════════════════════════════════════════════════════════
-- 14. SAAS BUSINESS LAYER: plans, subscriptions, billing, email queue
-- ══════════════════════════════════════════════════════════════════
-- IMPORTANT — table reuse, not duplication: the brief for this module
-- listed `company_invitations` and `employee_invitations` as tables
-- to add. Both already exist as ONE table: `invitations` (created in
-- §Multi-Tenant, above), which already carries `org_role` and is used
-- today for both manager-tier and employee-tier invites — the client
-- (invitationService.js) distinguishes the two only by which org_role
-- was invited, not by a separate table. No new invitation table is
-- created here; doing so would violate this project's own
-- "no duplicated code" standard.

create table if not exists plans (
  id              text primary key,              -- 'starter' | 'professional' | 'business' | 'enterprise'
  label           text not null,
  price_monthly   numeric,                          -- null = custom/contact sales (Enterprise)
  price_yearly    numeric,
  max_employees   int,                               -- null = unlimited
  max_locations   int,
  max_managers    int,
  storage_mb      int,
  features        jsonb not null default '{}',       -- {analytics, workforceIntelligence, advancedReports, ...}
  support_level   text,
  trial_days      int default 14
);

create table if not exists subscriptions (
  id                      uuid primary key default gen_random_uuid(),
  company_id              text unique not null references companies(id) on delete cascade,
  plan_id                 text not null references plans(id),
  state                   text not null default 'trial' check (state in ('trial','active','past_due','suspended','cancelled','archived')),
  billing_cycle           text default 'monthly' check (billing_cycle in ('monthly','yearly')),
  stripe_subscription_id  text,
  stripe_customer_id      text,
  trial_ends_at           timestamptz,
  current_period_end      timestamptz,
  state_changed_at        timestamptz default now(),
  state_change_reason     text,
  created_at              timestamptz default now(),
  updated_at              timestamptz default now()
);

create table if not exists billing_customers (
  id                  uuid primary key default gen_random_uuid(),
  company_id          text unique not null references companies(id) on delete cascade,
  stripe_customer_id  text unique not null,
  email               text,
  created_at          timestamptz default now()
);

-- Raw log of every Stripe webhook event received — the audit trail
-- stripe-webhook/index.ts writes to before processing each event, so
-- nothing is silently lost even if a specific event type isn't acted on.
create table if not exists billing_events (
  id           text primary key,                    -- Stripe's own event id — natural dedupe key
  event_type   text not null,
  payload      jsonb,
  received_at  timestamptz default now()
);

create table if not exists payment_methods (
  id                       uuid primary key default gen_random_uuid(),
  company_id               text not null references companies(id) on delete cascade,
  stripe_payment_method_id text not null,
  brand                    text,                       -- visa | mastercard | amex | ...
  last4                    text,
  exp_month                int,
  exp_year                 int,
  is_default               boolean default true,
  created_at               timestamptz default now()
);

create table if not exists invoices (
  id               text primary key,                  -- Stripe invoice id
  company_id       text references companies(id) on delete set null,
  stripe_customer_id text,
  amount_paid      numeric,
  currency         text default 'cad',
  status           text check (status in ('paid','open','void','uncollectible')),
  invoice_pdf_url  text,
  period_start     timestamptz,
  period_end       timestamptz,
  created_at       timestamptz default now()
);

create table if not exists email_queue (
  id          uuid primary key default gen_random_uuid(),
  template    text not null,                          -- matches emailService.js's TEMPLATES keys
  to_email    text not null,
  subject     text,
  html        text,
  payload     jsonb,
  status      text default 'queued' check (status in ('queued','sent','failed')),
  sent_at     timestamptz,
  created_at  timestamptz default now()
);

create table if not exists subscription_usage (
  id                uuid primary key default gen_random_uuid(),
  company_id        text not null references companies(id) on delete cascade,
  employee_count    int,
  location_count    int,
  manager_count     int,
  storage_used_mb   numeric default 0,
  computed_at       timestamptz default now()
);

create table if not exists trial_history (
  id             uuid primary key default gen_random_uuid(),
  company_id     text not null references companies(id) on delete cascade,
  plan_id        text references plans(id),
  started_at     timestamptz default now(),
  trial_ends_at  timestamptz,
  converted      boolean default false                 -- did this trial become a paying subscription
);

alter table plans               enable row level security;
alter table subscriptions       enable row level security;
alter table billing_customers   enable row level security;
alter table billing_events      enable row level security;
alter table payment_methods     enable row level security;
alter table invoices            enable row level security;
alter table email_queue         enable row level security;
alter table subscription_usage  enable row level security;
alter table trial_history       enable row level security;

-- plans: public read (every visitor needs to see pricing before signing up), no client writes
create policy plans_select on plans for select using (true);

-- Everything else: company-scoped, mirroring the same auth_company_ids()
-- pattern used everywhere else in this schema. Writes are intentionally
-- NOT granted broadly here — subscriptions/invoices/billing_customers/
-- payment_methods are written by the Edge Functions (service_role,
-- which bypasses RLS entirely) in response to real Stripe events, never
-- directly by an authenticated client. This mirrors exactly the "never
-- trust the client with payment state" principle stripe-webhook/index.ts's
-- header comment describes.
create policy subscriptions_select on subscriptions for select
  using (company_id = any(auth_company_ids()));
create policy billing_customers_select on billing_customers for select
  using (company_id = any(auth_company_ids()) and auth_has_permission(company_id, 'manage_billing'));
create policy payment_methods_select on payment_methods for select
  using (company_id = any(auth_company_ids()) and auth_has_permission(company_id, 'manage_billing'));
create policy invoices_select on invoices for select
  using (company_id = any(auth_company_ids()) and auth_has_permission(company_id, 'manage_billing'));
create policy subscription_usage_select on subscription_usage for select
  using (company_id = any(auth_company_ids()));
create policy subscription_usage_insert on subscription_usage for insert
  with check (company_id = any(auth_company_ids()));
create policy trial_history_select on trial_history for select
  using (company_id = any(auth_company_ids()));

-- billing_events: platform-admin only — this is Stripe's raw event log,
-- not a per-company view (a single event can reference data before a
-- company_id is even resolvable, e.g. the very first checkout.session.completed).
create policy billing_events_select on billing_events for select
  using (exists (select 1 from company_users where user_id = auth.uid() and org_role = 'platform_super_admin'));

-- email_queue: a company can see its own queued emails (for support/
-- debugging visibility), never another company's.
create policy email_queue_select on email_queue for select
  using (exists (
    select 1 from company_users cu
    join profiles p on p.id = cu.user_id
    where cu.user_id = auth.uid() and p.email = email_queue.to_email
  ) or exists (
    select 1 from company_users where user_id = auth.uid() and org_role = 'platform_super_admin'
  ));

create index if not exists idx_subscriptions_company on subscriptions(company_id);
create index if not exists idx_subscriptions_state on subscriptions(state);
create index if not exists idx_invoices_company on invoices(company_id, created_at desc);
create index if not exists idx_email_queue_status on email_queue(status);
create index if not exists idx_usage_company_date on subscription_usage(company_id, computed_at desc);

-- Seed the plan catalog — mirrors subscriptionService.js's PLANS object
-- exactly, so client and database never disagree about what a plan includes.
insert into plans (id, label, price_monthly, price_yearly, max_employees, max_locations, max_managers, storage_mb, features, support_level, trial_days) values
  ('starter','Starter',39,390,10,1,2,500,'{"analytics":false,"workforceIntelligence":false,"advancedReports":false,"notifications":true,"nfc":true,"gps":true,"apiAccess":false}','email',14),
  ('professional','Professional',79,790,25,3,5,2000,'{"analytics":true,"workforceIntelligence":false,"advancedReports":true,"notifications":true,"nfc":true,"gps":true,"apiAccess":false}','email',14),
  ('business','Business',149,1490,75,10,15,10000,'{"analytics":true,"workforceIntelligence":true,"advancedReports":true,"notifications":true,"nfc":true,"gps":true,"apiAccess":true}','priority',14),
  ('enterprise','Enterprise',null,null,null,null,null,null,'{"analytics":true,"workforceIntelligence":true,"advancedReports":true,"notifications":true,"nfc":true,"gps":true,"apiAccess":true}','dedicated',30)
on conflict (id) do nothing;

-- ══════════════════════════════════════════════════════════════════
-- 15. SEED (mirrors the client-side demo data for a fresh project)
-- ══════════════════════════════════════════════════════════════════
=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
insert into companies (id, name, logo_initials, industry, employee_count_band, country, province, timezone, currency, language, payroll_week_start, business_open, business_close, plan)
values ('co_default','SmartTime Demo Co.','SD','warehouse','11-50','Canada','Ontario','America/Toronto','CAD','en','monday','07:00','19:00','business')
on conflict (id) do nothing;

<<<<<<< HEAD
insert into subscriptions (company_id, plan_id, state, billing_cycle, trial_ends_at)
values ('co_default','starter','trial','monthly', now() + interval '14 days')
on conflict (company_id) do nothing;


=======
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305



