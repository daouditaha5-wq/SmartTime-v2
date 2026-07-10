# SmartTime — Launch Checklist (smarttime.ca)

## How to use this document

Each section is a gate — don't move to onboarding real customers until Technical and
Security readiness are both fully checked. Business and Support readiness can be
worked in parallel but should also be complete before the first real signup.

---

## 1. Technical readiness

- [x] All 33 database tables defined, RLS enabled and policy-covered (`security.md` §1)
- [x] 4 real RLS gaps found and fixed during the security audit (`security.md` §1.2)
- [x] 6 real XSS vulnerabilities found and fixed (`security.md` §4.1)
- [x] Unit test suite passing (19/19 — `npm test`, see `testing.md`)
- [x] All HTML files structurally valid, all inline/external JS syntax-valid
      (verified via automated CI, see `.github/workflows/ci.yml`)
- [x] Old `.io` domain → `smarttime.ca` domain migration complete, verified by
      automated CI check
- [x] `noindex` applied to authenticated pages (login/app/employee/organization),
      proper OpenGraph/canonical metadata added to the public marketing page
- [ ] Real authentication (Supabase Auth) replacing the demo credential array —
      **hard blocker**, see `security.md` §2.1
- [ ] `security_events`/`system_logs` tables actually instrumented (currently
      schema-only, no live writes — see `production-architecture.md` §11)
- [ ] E2E test suite (Playwright, per `testing.md`'s recommended next step) —
      currently only unit tests exist for pure-logic modules
- [ ] Content-hashed/versioned filenames for shared JS/CSS (see
      `deployment-guide.md` §"Rollback process" — currently a real but unaddressed
      caching/rollback risk)

## 2. Security readiness

- [x] Full security audit performed and documented (`security.md`)
- [x] No hardcoded secrets/API keys found (verified, not assumed — grep-based audit)
- [x] `service_role` key confirmed absent from all client-shipped files (now an
      automated CI check, not just a one-time manual grep)
- [x] Incident response plan documented (`incident-response.md`)
- [ ] Real authentication — same blocker as Technical readiness above; listed twice
      deliberately, since it's simultaneously a technical gap and the single most
      important security gap
- [ ] Rate limiting on login attempts — not possible without a real backend to
      enforce it against (depends on the auth blocker above)
- [ ] A security review of this exact document's findings by a second person before
      launch — this audit was thorough but was a single pass by one reviewer; see
      `PRODUCTION_REPORT.md`'s own stated limitation on that point

## 3. Business readiness

- [ ] Pricing/plan tiers finalized and reflected accurately in
      Organization Admin's Subscription panel (currently shows Starter/Business/
      Enterprise as configured in the Multi-Tenant module's seed data — confirm
      these match actual go-to-market plans before real signups see them)
- [ ] Terms of Service / Privacy Policy pages exist and are linked from `index.html`
      and the signup flow — **not present in this codebase**; this is a real gap,
      not an oversight to gloss over. No legal documents were drafted as part of any
      engineering pass in this project's history.
- [ ] Support contact (`sales@smarttime.ca`, already updated from the old domain —
      see `production-architecture.md` §3) is a real, monitored inbox before launch

## 4. Customer onboarding readiness

- [ ] First-run onboarding flow (`st_onboarding='pending'` overlay in `app.html`)
      tested end-to-end with a genuinely new signup, not just the demo accounts
- [ ] Invitation email delivery — **blocked by the same "no email provider
      connected" gap** noted in `security.md` §2.3 and
      `supabase-production-checklist.md` §"Email configuration". Invitations
      currently work fully within the app (pending list, accept flow) but the
      "employee receives an email" step of that workflow has no real email behind
      it yet — see `NOTIFICATION_SYSTEM_ARCHITECTURE.md` for the exact same caveat
      on notification emails.
- [ ] A real company's first location + first few employees created as a guided
      walkthrough (not automated — a human onboarding session) for at least the
      first handful of customers, until the flow is proven smooth enough to be
      fully self-serve

## 5. Support readiness

- [ ] `incident-response.md` reviewed by whoever holds on-call responsibility
- [ ] A real (not template) contact list filled into `incident-response.md`'s
      "Who to contact" section
- [ ] Support team (even if it's one person at launch) has read `known-limitations`
      context (client-only auth, no email, two notification surfaces in the
      Employee app) so they're not surprised by a customer question about something
      that's a known, documented gap rather than a bug report

---

## 6. Final User Acceptance Testing (business workflow checklist)

Distinct from `testing.md`'s technical QA plan — this is "does the business
workflow make sense end to end," run against a real deployed URL, ideally by someone
who didn't build the feature.

| Workflow | Steps | Pass criteria |
|---|---|---|
| Company registration | Sign up as a new company via `login.html`'s signup tab | Redirected to `app.html`, onboarding overlay appears, company exists in Organization Admin |
| Admin login | Log in as the new company's owner | Dashboard loads with zero-state (no employees yet), no errors |
| Employee creation | Employees → New Employee → fill form → save | Appears in employee list, has a valid QR/NFC id auto-generated |
| Employee invitation | Organization Admin → invite the new employee's real email | Invitation appears pending; **email delivery is the known gap above** — verify the in-app accept flow (Simulate Accept) works even though real email doesn't yet |
| Schedule creation | Scheduling → create a shift for the new employee | Appears on the calendar, employee sees it in their mobile app view |
| Employee mobile login | Log in as the invited employee (once activated) | Redirected to `employee.html`, sees their assigned shift |
| NFC punch | Simulate an NFC punch-in on the employee's device | Session recorded, manager receives a real-time notification |
| GPS validation | Punch in from within vs. outside the configured geofence | Correct accept/flag behavior in both cases |
| Attendance report | Manager generates an Attendance Report for the pay period | Report reflects the test punch accurately, CSV/Excel/PDF export all work |
| Notification delivery | Trigger a schedule change for the test employee | Employee's notification bell updates (same-tab and cross-tab, per `NOTIFICATION_SYSTEM_ARCHITECTURE.md`) |
| Analytics | Manager views Workforce Intelligence for the test company | KPIs reflect the test data accurately, no NaN/undefined displayed |
| Policy changes | Manager adjusts the overtime threshold in Workforce Policies | New punches respect the updated policy (verify against the specific integration points listed in `business-rules.md` §2 — not all attendance math is policy-driven yet) |
| Permissions | Downgrade the test employee's role, attempt a manager-only action | Correctly blocked, both in the UI and (once real auth exists) at the RLS layer |

---

## 7. Final production score

Evaluated across the dimensions requested, each grounded in specific evidence from
this project's audit history rather than a general impression:

| Dimension | Score | Basis |
|---|---|---|
| **Architecture** | 8/10 | Clean separation of concerns across 5 host pages + 20+ shared service files, consistent multi-tenant scoping pattern reused correctly across every module, RLS as the sole real authorization boundary is a legitimate and well-executed choice for this feature set. Held back from 10 because there's no server-side automation layer yet (client-side setInterval-based automation engine — see `NOTIFICATION_SYSTEM_ARCHITECTURE.md` §4 — is a real, documented limitation, not a hidden one). |
| **Security** | 7/10 | Per `PRODUCTION_REPORT.md`. Real cross-tenant RLS gaps and real XSS vulnerabilities were found and fixed this project, which is a good sign for audit rigor — but authentication remains client-side-only, which is the reason this can't score higher. |
| **Performance** | Not formally scored | No load testing has been performed against a real Supabase project (none is connected in this environment). The architecture (static files, CDN-friendly, RLS-filtered queries) has no known red flags, but "no known red flags" is not the same as "load tested," and claiming a score here would overstate what's actually been verified. |
| **Deployment** | 6/10 | Genuinely static-host-ready today, environment injection pattern is sound, CI now runs real checks automatically. Held back because there's no automated deploy step yet (deliberately left as a documented stub pending a hosting decision) and no cache-busting filename strategy. |
| **UX** | Not formally scored, same reasoning as Performance | UI consistency, accessibility, and responsive behavior were addressed in an earlier polish pass, but no systematic UX research or real-user testing has occurred — scoring this would be asserting user validation that hasn't happened. |
| **Maintainability** | 8/10 | Consistent module patterns (data-action dispatchers, self-scoped CSS tokens, shared `esc()`/dual-write conventions) made this exact audit pass tractable — findings could be traced to specific files quickly because the codebase is organized predictably. Six-plus documentation files exist and were kept current across modules. Held back slightly because two known-and-documented architectural seams exist (two notification surfaces in the Employee app, two analytics pages in the Manager dashboard) that a future pass should consolidate. |

## Overall recommendation

**Not yet ready for real customer signups.** The blocking item is singular and
well-defined: replace client-side demo authentication with Supabase Auth
(`security.md` §2.1, restated as the #1 item in both Technical and Security
readiness above). Everything else on this checklist is either already complete or a
scoped, documented, non-blocking follow-up. Once real authentication is live, this
checklist's remaining unchecked items are a realistic, prioritized punch list — not
a sign of a shaky foundation.
