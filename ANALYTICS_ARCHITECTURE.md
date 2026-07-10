# SmartTime — Analytics & Workforce Intelligence Module
### Architecture Documentation

---

## 1. What was built, and where

Five new files, wired additively into `app.html` only (analytics is a manager/owner tool — it doesn't belong in the Employee Mobile App, and Organization Admin already has its own lighter-weight Overview KPIs from the multi-tenant module):

| File | Role |
|---|---|
| `analyticsService.js` | Pure computation layer. Every function takes existing data and returns numbers/objects — zero DOM access. This is what everything else is built on. |
| `analyticsDashboard.js` | UI rendering layer. Builds the Executive Dashboard, Attendance Analytics (daily/weekly/monthly), Employee Performance profiles, Location Analytics, and Schedule Analytics — all as one mounted widget. |
| `reportsService.js` | Report builders (attendance/hours/schedule/time-off) + three real export formats (CSV, Excel, PDF). |
| `insightEngine.js` | Rule-based insight generator — the explicitly-requested **foundation for future AI**, not AI itself. |
| `analytics-ui.css` | Self-scoped design tokens (`--ax-*`), same portability pattern as the notification system's `--ntf-*` — drops into `app.html` without colliding with its internal variable names. |

**Host integration** — `app.html` got exactly:
1. Four `<script src>` + one `<link rel="stylesheet">` in `<head>` (load order matters: `analyticsService.js` before `reportsService.js`, since the latter reads `AnalyticsSvc.AK` at load time).
2. One new sidebar item, **Workforce Intelligence**, sitting beside (not replacing) the existing Analytics tab.
3. One new page container: `<div id="pg-intelligence"><div id="intelligence-mount"></div></div>`.
4. One `renderIntelligence()` function that lazy-mounts `AnalyticsDashboard` on first visit to the page (so it costs nothing until a manager actually opens it), reusing the `resolveNotifCompanyId()` helper the notification module already added — not a new duplicate of that logic.

The **existing** `pg-analytics` page (7-day hours chart, department breakdown, labor cost, most-active employees — built in the Manager Control System module) is completely untouched. Workforce Intelligence is a deeper, second analytics surface, not a replacement.

---

## 2. Why two analytics pages exist now — an honest tradeoff

Same situation as the notification module's employee-app seam, and worth naming directly rather than hiding: `app.html` now has **two** analytics destinations — the original "Analytics" tab (department hours, live team status, labor cost) and the new "Workforce Intelligence" tab (executive KPIs, daily/weekly/monthly attendance views, employee performance profiles, location comparison, schedule analytics, reports, insights). They don't contradict each other — Workforce Intelligence is a superset in ambition — but a manager will see two separate places to look for numbers. Consolidating them into one page was not done here because the brief for this module explicitly says "do not rebuild existing modules," and merging them would mean restructuring the existing Analytics page's markup and render function. If you want that consolidation, it's a small, well-scoped follow-up.

---

## 3. Data flow — how a KPI card gets its number

```
Manager opens Workforce Intelligence
        │
        ▼
AnalyticsDashboard.mount({containerEl, companyId})
        │
        ▼
renderExecutiveDashboard() calls AnalyticsSvc.attendanceKPIs(companyId, start, end)
        │
        ▼
attendanceKPIs() reads st2_shifts + st2_sess (same keys Scheduling/Attendance
already own — read-only), filtered to employees whose st3_members row matches
this companyId (same multi-tenant scoping pattern the Manager Control System
and Notification modules already established)
        │
        ▼
Returns {attendanceRate, lateArrivalRate, earlyDepartureRate, missingPunches,
         avgWorkingHours, totalHours, ...} — plain numbers, no DOM
        │
        ▼
renderExecutiveDashboard() formats them into KPI card HTML and writes it
```

Every other section (Location Analytics, Employee Performance, Schedule Analytics) follows the identical shape: a pure `AnalyticsSvc` function → a `AnalyticsDashboard` render function → DOM. This separation is what makes `reportsService.js` possible without duplicating any calculation — a report is just `AnalyticsSvc` output formatted as rows instead of cards.

---

## 4. Reports — what's real in each export format

Being precise, since "export" claims are easy to overstate:

- **CSV** — a real `Blob` download. Standard, no caveats.
- **Excel** — a real **SpreadsheetML 2003 XML** file (plain text, valid `.xls`) that Excel opens natively with actual cell formatting (header row styled, not just a renamed CSV). No library, because none is needed — this format has been part of Excel for over 20 years and is exactly what "no heavy libraries" points toward.
- **PDF** — a print-formatted HTML view opened in a new tab, followed by `window.print()`. This is a genuine, working, zero-dependency path to a PDF (via the browser/OS's own "Save as PDF" printer) — it is **not** a JS library generating a PDF binary directly. That distinction matters: if you later want a PDF generated headlessly (e.g., emailed as an attachment without the user clicking anything), that needs a real PDF library or a server-side renderer, which this module deliberately did not add un-asked.

---

## 5. The Insight Engine — foundation, not AI, and why the shape matters

Per the brief: **do not implement AI, build the foundation only.** The registry pattern is the actual deliverable here, not the six rules that ship with it:

```js
registerRule('attendance_trend', (ctx) => { ... deterministic math ... });
```

Six rules ship today, all pure arithmetic over `AnalyticsSvc` output:
- **`attendance_trend`** — compares today's attendance rate against a snapshot from up to 14 days ago (`performance_metrics` history), flags moves ≥5%.
- **`location_overtime_outlier`** — flags any location whose labor hours exceed 130% of the cross-location average.
- **`chronic_lateness`** — flags any employee late for ≥40% of their shifts (minimum 3 shifts sampled, to avoid false positives on someone's second day).
- **`schedule_coverage_risk`** — flags periods with uncovered (no-show) shifts, severity escalating at 3+.
- **`overtime_spike`** — flags total overtime ≥8h in the selected range, critical at ≥20h.
- **`missing_punches`** — flags shifts with zero attendance record at all.

`InsightEngine.runAll(context)` runs every registered rule, catches individual rule failures so one broken rule can't take down the panel, sorts by severity, and logs every insight produced to `insight_logs` (both locally and, when configured, to Supabase) — building the historical record a future AI layer would train or evaluate against.

The extension point is documented directly in the file: a real AI rule is just another `registerRule()` call whose function happens to `fetch()` an API instead of doing arithmetic. Nothing else in this file, `runAll()`, or any caller needs to change when that day comes.

---

## 6. Multi-tenant isolation

Every `AnalyticsSvc` function that touches employee-level data filters through `st3_members` first — an employee only appears in a company's analytics if their `email` has an active membership row for that `companyId`. This is the same boundary the Multi-Tenant and Notification modules already enforce, reused rather than reimplemented. Supabase RLS policies for all four new tables (`analytics_events`, `reports`, `insight_logs`, `performance_metrics`) gate reads behind `auth_has_permission(company_id, 'view_analytics')` — the same permission key the Manager Control System's RBAC matrix already defines, so a Supervisor role (which defaults to `view_analytics: false` in that matrix) correctly cannot pull analytics even with a valid session.

---

## 7. What's real vs. architecturally-ready-but-dormant

**Real and working today:** every KPI, every chart (CSS-only bars/horizontal bars, no charting library), daily/weekly/monthly attendance views, employee performance profiles, location comparison with department filtering, schedule analytics, all three report exports, the insight engine and its six rules, local persistence of reports/insights/metrics history.

**Architecturally real, dormant without credentials:** Supabase dual-write for all four new tables — same `window.SMARTTIME_SUPABASE_URL`/`_KEY` activation pattern as every prior module, sharing one client setup (`AnalyticsSvc.syncToSupabase`) across all three service files rather than each reimplementing it.

**Explicitly out of scope per the brief:** actual AI-generated insights (`insightEngine.js`'s entire job was to be ready for this, not to do it).
