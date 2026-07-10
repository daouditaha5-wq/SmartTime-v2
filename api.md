# SmartTime — Workforce Policies Engine API Reference

> New document (see note in `architecture.md`). Covers the 8 files this module adds.
> Every function listed here is real, shipped, and callable — this is not a proposed API.

## `PolicyEngine` — the facade every other module should use

```js
PolicyEngine.getEffectivePolicy(companyId, {locationId, employeeId} = {})
  // → { value: <fully merged policy object>, sources: {'overtime.dailyThresholdHours':'company', ...} }

PolicyEngine.getValue(companyId, dottedPath, context = {})
  // → the resolved value at that path, e.g. getValue(co, 'overtime.dailyThresholdHours')

PolicyEngine.whichLevelSet(companyId, dottedPath, context = {})
  // → 'platform' | 'company' | 'location' | 'employee'

PolicyEngine.savePolicy(level, id, partialPolicy, authorEmail, companyIdForAudit)
  // Validates first (via PolicyValidator), only persists if no 'error'-severity issues.
  // → { saved: boolean, validation: {valid, errors[], warnings[], issues[]} }

PolicyEngine.deleteOverride(level, id, authorEmail, companyIdForAudit)
  // Removes an override at this level — that field now inherits from the level above.

// Attendance-facing convenience helpers (all built on getValue):
PolicyEngine.isLatePunch(companyId, scheduledStartMin, actualMin, context)   // → boolean
PolicyEngine.isEarlyPunch(companyId, scheduledStartMin, actualMin, context)  // → boolean
PolicyEngine.overtimeThresholds(companyId, context)   // → {dailyHours, weeklyHours, doubleHours, requiresApproval}
PolicyEngine.geofenceConfig(companyId, context)        // → {required, radiusMeters, accuracyThresholdMeters, remoteWorkAllowed}
PolicyEngine.breakConfig(companyId, context)            // → {autoDeduct, minMinutes, maxMinutes, mandatory}
```

## `RulesEngine` — attendance decisions built on `PolicyEngine`

```js
RulesEngine.evaluatePunch({companyId, locationId, employeeId, scheduledStartTime,
                            scheduledEndTime, punchTime, gps})
  // → { isLate, minutesLate, isEarly, minutesEarly,
  //     geofence: {valid, reason, distanceMeters?},
  //     isHoliday, holidayPayEligible, warnings: [] }

RulesEngine.evaluateMissingPunchOut(companyId, {locationId, employeeId, punchInTime})
  // → { isOverdue, hoursOpen, shouldAutoPunchOut, reminderEligible }

RulesEngine.calculateOvertimeSplit(companyId, {dailyHoursWorked, weeklyHoursWorked,
                                                isWeekend, isNightShift, isHoliday}, context)
  // → { regularHours, overtimeHours, doubleOvertimeHours, appliedMultiplier,
  //     weeklyOvertimeTriggered, requiresApproval }

RulesEngine.evaluateBreak(companyId, breakMinutes, context)
  // → { valid, issues: [], deductFromWorkedHours, minutesToDeduct }
```

## `PolicyService` — storage, versioning, audit (used internally by `PolicyEngine`; callable directly if you need raw access)

```js
PolicyService.platformDefaults()                         // → the full default policy object
PolicyService.getPolicy(level, id)                        // → partial policy at that level, or null
PolicyService.savePolicy(level, id, partial, author, companyId)
PolicyService.deletePolicyOverride(level, id, author, companyId)
PolicyService.getVersionHistory(level, id)                 // → [{id, snapshot, author, createdAt}, ...] newest first
PolicyService.rollback(level, id, versionId, author, companyId)
PolicyService.logAudit(companyId, {action, level, scopeId, author, summary})
PolicyService.getAuditLog(companyId, limit = 100)
```

## `PolicyInheritance` — pure merge algorithm

```js
PolicyInheritance.deepMerge(base, override)   // → new object, override wins per-field
PolicyInheritance.resolve({platform, company, location, employee})
  // → { value: <merged>, sources: <path → level map> }
PolicyInheritance.getPath(obj, 'a.b.c')        // → obj.a.b.c, or undefined
```

## `PolicyValidator` — conflict detection

```js
PolicyValidator.registerRule(name, (policy) => Issue[] | null)
PolicyValidator.validate(policy)
  // → { valid, errors: Issue[], warnings: Issue[], issues: Issue[] }
  // Issue = { field, severity: 'error'|'warning', message, rule }
```

## `HolidayService`

```js
HolidayService.listCountryProfiles()                     // → [{code, name, profileId}, ...]
HolidayService.generateNationalHolidays(countryCode, year) // → [{name, date, scope, recurring, country}, ...]
HolidayService.listHolidays(companyId, {locationId, year})
HolidayService.addHoliday(companyId, {name, date, scope, locationId, holidayPayEligible})
HolidayService.removeHoliday(holidayId)
HolidayService.seedFromCountry(companyId, countryCode, year)  // → number of holidays added
HolidayService.isHoliday(companyId, dateStr, locationId)       // → boolean
```

## `GeofenceService`

```js
GeofenceService.haversineMeters(lat1, lng1, lat2, lng2)   // → distance in meters
GeofenceService.listGeofences(companyId, locationId)
GeofenceService.saveGeofence(companyId, locationId, {lat, lng, radiusMeters, label})
GeofenceService.removeGeofence(geofenceId)
GeofenceService.validatePunchLocation(companyId, locationId, {lat, lng, accuracyMeters}, context)
  // → { valid, reason, distanceMeters? }
  // reason ∈ 'gps_not_required'|'remote_work_allowed'|'no_gps_data'|'accuracy_too_low'
  //         |'no_geofence_configured'|'within_geofence'|'outside_geofence'
```

## `PolicyUI` — the admin interface

```js
PolicyUI.mount({containerEl, companyId, authorEmail})
  // Renders the full Workforce Policy Center into containerEl. Call once;
  // internally re-renders itself on every save/scope-change/search.
```

There is no other public method — everything else (category rendering, the audit
modal, version history, holiday/geofence sub-panels) is internal to the mounted
widget and driven by its own `data-action` click dispatcher, not meant to be called
from outside.
