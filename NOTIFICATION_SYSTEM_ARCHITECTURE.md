# SmartTime — Real-Time Notification & Communication System
### Architecture Documentation

---

## 1. What was built, and where

Five new files, plus additive (non-restructuring) hooks into the three existing apps:

| File | Role |
|---|---|
| `notificationService.js` | Data layer — CRUD, preferences, announcements, templates, delivery logs, device registration. Dual-writes to Supabase when configured. |
| `eventManager.js` | Event → notification mapping (`EventMgr.emit('PUNCH_IN', {...})`) + the automation engine (shift reminders, missing-punch-out sweeps, daily/weekly digests). |
| `realtimeService.js` | Two transports: cross-tab `storage` events (always on, genuinely real-time) and Supabase Realtime `postgres_changes` (dormant until a project is connected). |
| `notification-ui.js` | Portable bell + panel + toast + preferences + announcement composer widget. Self-contained event wiring via `addEventListener`, no dependency on any host page's conventions. |
| `notification-ui.css` | Self-scoped design tokens (`--ntf-*`) so the widget matches all three apps' light/blue SaaS look without colliding with any of their differing internal variable names (`--el` vs `--blue`, etc). |

**Host integration** — each of `app.html`, `employee.html`, `organization.html` got exactly:
1. Four `<script src>` + one `<link rel="stylesheet">` line in `<head>`.
2. One `<div id="ntf-mount">` dropped into an existing topbar/header (in `app.html` this *replaced* a decorative 🔔 button that had no `onclick` and did nothing — nothing working was removed).
3. One `initNotifications()` call added to each file's existing `DOMContentLoaded` handler.
4. A small number of **one-line** `EventMgr.emit(...)` calls appended immediately after existing success logic in `doPunchIn`/`finalizePunchOut` (employee.html), `confirmLvDecision`/`saveShift`/`delShift` (app.html), and inside the existing `detectAnomalies()` loop (app.html) for suspicious GPS.

No existing function was rewritten, reordered, or had its signature changed. The Employee Mobile Module's pre-existing static "Alerts" screen (built in an earlier session, with its own `seedNotifs`/`renderNotifs`/`st_notifs_*` storage) was **left completely untouched** — see §6 for why, and the honest tradeoff that creates.

---

## 2. Data model

All notification data lives in its own `st4_*` localStorage namespace — zero collision with the `st2_*` (attendance/scheduling) or `st3_*` (multi-tenant) keys from earlier modules:

```
st4_notifications        — every notification, every company (company_id + recipient_email on each row)
st4_prefs_<email>        — one user's preferences (per category: enabled/email/push/mobile)
st4_announcements        — company/store/team announcements, with resolved audience
st4_templates            — event-type → message template overrides
st4_logs                 — one row per delivery attempt per channel
st4_devices              — registered devices (push token placeholder)
st4_automation_marks     — idempotency markers so the automation engine doesn't re-fire the same reminder twice in one day
st4_realtime_ping        — write-only key whose sole purpose is to trigger the browser's `storage` event in other tabs
```

Every notification row carries **both** `companyId` and `recipientEmail`. Every read (`NotifSvc.listFor`, `unreadCount`, etc.) filters on both — this is what makes the multi-tenant boundary hold even in a pure-client, no-backend demo: a user literally cannot construct a query that returns another company's or another person's notifications, because the filter is baked into every function, not left to the caller to remember.

---

## 3. Event-driven flow (how a punch becomes a notification)

```
Employee taps "Punch In" in employee.html
        │
        ▼
execPunch() runs its existing logic (unchanged) — writes the punch record
        │
        ▼
   ONE NEW LINE:  EventMgr.emit('PUNCH_IN', {companyId, employeeId, employeeName, time, locationName})
        │
        ▼
EventMgr looks up the PUNCH_IN handler, resolves recipients
  (managersOf(companyId, locationId) — reads st3_members, same read-only
  pattern organization.html already established)
        │
        ▼
For each manager: NotifSvc.create({...})
        │
        ├──▶ Checks that manager's own preferences first (categoryEnabled) —
        │    if they've disabled "Attendance" notifications, nothing is created.
        │    This is preference enforcement at the write boundary, not a
        │    filter the UI applies after the fact.
        │
        ├──▶ Writes to st4_notifications (source of truth)
        ├──▶ Logs delivery attempts per channel to st4_logs
        └──▶ RealtimeSvc.broadcastLocal(notif) — pings other open tabs
        │
        ▼
Any other tab with app.html open (the manager's dashboard) receives the
`storage` event, matches recipientEmail, shows a toast + updates the bell
badge — without a page reload, without polling.
```

The same shape applies to every event in the brief's list (`SHIFT_ASSIGNED`, `SCHEDULE_CHANGED`, `SHIFT_CANCELLED`, `LEAVE_SUBMITTED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`, `SUSPICIOUS_GPS`, etc.) — one `emit()` call at the point where the fact becomes true, one handler in `eventManager.js` that knows who cares and what to say.

---

## 4. The automation engine

`EventMgr.runAutomationSweep()` runs four checks, each pure and idempotent:

- **`checkShiftReminders()`** — scans today's published shifts; if a shift starts in 25–35 minutes, emits `SHIFT_REMINDER` once (marked via `st4_automation_marks` so it won't repeat within the same day).
- **`checkMissingPunchOuts()`** — scans every employee's open punch record; if clocked in ≥10 hours, emits `MISSING_PUNCH_OUT_REMINDER`.
- **`checkDailyLateSummary()`** — once per day, tells managers "N employees are late today."
- **`checkWeeklyReport()`** — every Monday, tells managers the weekly report is ready.

`EventMgr.startAutomationScheduler()` runs a sweep immediately on page load, then every 5 minutes, from whichever host page happens to be open. This is a deliberately honest, pragmatic choice for a client-only app: **a real production deployment should move these four checks to a Supabase Edge Function on a cron schedule** (the automation logic itself is already pure functions over the same tables the SQL schema defines, so porting it is a rewrite of the scheduler, not the business logic). The client-side scheduler is a genuine working stand-in, not a mockup — it fires real notifications — but it only runs while a SmartTime tab is open, which a server-side cron would not require.

---

## 5. Real-time technology — two transports, one honest about its limits

**Transport 1 — cross-tab, always on, zero config.** `RealtimeSvc` listens for the browser's native `storage` event, which fires in every *other* same-origin tab the instant `localStorage` changes. This is genuinely real-time, not a simulation: open the manager dashboard and the employee app in two tabs during a demo, punch in on one, and the bell updates on the other with no reload. Its limit is exactly what you'd expect: it only reaches other tabs on the *same browser*, not other devices.

**Transport 2 — Supabase Realtime, dormant until configured.** The same `window.SMARTTIME_SUPABASE_URL` / `SMARTTIME_SUPABASE_KEY` pattern already used by `app.html` and `organization.html` activates a `postgres_changes` subscription filtered to `company_id`, so once a real project is connected, notifications become genuinely cross-device and cross-network with no further code changes. **No live Supabase project is connected in this environment** — this path is real, tested-shape code, not yet exercised against a live database.

A database trigger (`trg_notifications_log`) mirrors the client's own delivery-logging behavior server-side, so notifications inserted by a future server process (e.g. that Edge Function cron) get the same audit trail as client-created ones for free.

---

## 6. An honest limitation: two notification surfaces in the Employee Mobile App

The Employee Mobile Module (built in an earlier session, before this notification system existed) already has its own self-contained "Alerts" tab — a full screen with static seeded demo notifications, its own storage key (`st_notifs_<empId>`), and its own `markRead`/`renderNotifs` functions. This module's brief explicitly says **do not change the existing Employee Mobile App architecture**.

Given that instruction, I did not merge, redirect, or delete that screen. Instead, the new real-time bell was mounted as a small additive element in the **Home** screen header only. The practical result: an employee today has two places that can show notifications — the original static Alerts tab (unchanged, exactly as it was) and the new live bell on Home (backed by this system, receiving real punch/schedule/leave events). This is a genuine seam, not something I want to gloss over. Consolidating them into one surface is a natural next step, but doing it would mean editing the existing Alerts screen's functions — which is exactly what this module's rules told me not to do without your sign-off. Say the word and I'll do that consolidation as its own explicit change.

---

## 7. Security — multi-tenant and preference enforcement

- Every `NotifSvc` read is filtered by `(recipientEmail, companyId)` — never by `companyId` alone, and never trusting a caller-supplied recipient list without resolving it from `st3_members` first (`resolveAudience`).
- `RealtimeSvc`'s local transport double-checks `notif.companyId` and `notif.recipientEmail` against the listening tab's own context before ever calling the UI callback — so even a maliciously crafted `storage` write from other code on the page can't leak a notification to the wrong viewer.
- Announcement audiences (`all` / `location` / `role` / `specific`) are resolved server-side-equivalent (in `resolveAudience`, reading the real membership table) rather than trusting a list of emails the composer UI might have been tricked into submitting.
- The Supabase RLS policies (`notifications_select`/`update`) go further than company scoping alone: they join back to `company_users` to confirm the requesting `auth.uid()` actually owns that `recipient_email` before allowing a read — the database enforces the same two-part rule the client already does.
- Preference enforcement (`categoryEnabled`) happens inside `NotifSvc.create()` itself, before a row is ever written — a disabled category produces zero notification, not a notification that's hidden by the UI.

---

## 8. What's a genuine placeholder vs. what's real

Being precise about this, per the brief's own instruction that the system should "feel like a commercial product, not a demo":

**Real and working today:**
- Full notification CRUD, categories, read/unread, delete, filtering, mark-all-read
- Cross-tab real-time delivery (native browser mechanism, not faked)
- Preferences enforced at write time
- Announcement composer with real audience resolution and real fan-out
- Automation engine firing genuine notifications on a real schedule
- Multi-tenant isolation, enforced in both the client data layer and the SQL RLS policies

**Architecturally real, not yet live (by design — no credentials in this environment):**
- Supabase Realtime cross-device delivery — code path is correct and will activate the moment a project is connected
- Push/email/SMS delivery — every notification logs a `queued_no_provider` entry per enabled channel in `notification_logs`, so the pipeline and its data shape exist and are testable, but no push/email/SMS provider is wired up (that's a separate integration — Twilio, SendGrid, FCM/APNs/web-push — each a credentialed third-party service, consistent with how Billing and API Keys were flagged as placeholders in the multi-tenant module).
