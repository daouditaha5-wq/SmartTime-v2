/* ══════════════════════════════════════════════════════════════════
   SmartTime — rulesEngine.js
   ══════════════════════════════════════════════════════════════════
   The attendance-calculation-facing API. Where PolicyEngine answers
   "what is the configured value", RulesEngine answers "given this
   actual event, what should happen" — it's the layer Attendance,
   Scheduling, and Notifications would call to replace their own
   hardcoded math with policy-driven decisions.

   This file does the arithmetic; it never reads storage directly —
   everything comes through PolicyEngine/GeofenceService/HolidayService,
   so a company's configured policy is the only source of truth for
   every decision made here.
   ══════════════════════════════════════════════════════════════════ */

const RulesEngine=(function(){

  function t2m(t){if(!t)return 0;const[h,m]=t.split(':').map(Number);return h*60+m;}

  // ── PUNCH EVALUATION ─────────────────────────────────────────────
  // The single call site Attendance code should make on every punch-in:
  // returns a full decision object, not just a boolean, so the caller
  // can show the right message and log the right thing.
  function evaluatePunch({companyId,locationId,employeeId,scheduledStartTime,scheduledEndTime,punchTime,gps}){
    const context={locationId,employeeId};
    const punchDate=new Date(punchTime);
    const punchMin=punchDate.getHours()*60+punchDate.getMinutes();

    const result={
      isLate:false,isEarly:false,minutesLate:0,minutesEarly:0,
      geofence:{valid:true,reason:'not_checked'},
      isHoliday:false,holidayPayEligible:false,
      warnings:[],
    };

    if(scheduledStartTime){
      const startMin=t2m(scheduledStartTime);
      if(PolicyEngine.isLatePunch(companyId,startMin,punchMin,context)){
        result.isLate=true;
        const graceMin=PolicyEngine.getValue(companyId,'workingHours.gracePeriodAfterMin',context)??10;
        result.minutesLate=punchMin-startMin-graceMin;
      }
      if(PolicyEngine.isEarlyPunch(companyId,startMin,punchMin,context)){
        result.isEarly=true;
        const graceMin=PolicyEngine.getValue(companyId,'workingHours.gracePeriodBeforeMin',context)??15;
        result.minutesEarly=startMin-graceMin-punchMin;
      }
    }

    if(gps){
      result.geofence=GeofenceService.validatePunchLocation(companyId,locationId,gps,context);
      if(!result.geofence.valid)result.warnings.push('Punch recorded outside the authorized work zone.');
    }else{
      const gpsCfg=PolicyEngine.geofenceConfig(companyId,context);
      result.geofence={valid:!gpsCfg.required,reason:gpsCfg.required?'no_gps_data':'gps_not_required'};
      if(gpsCfg.required)result.warnings.push('GPS data was required but not provided.');
    }

    const dateStr=punchDate.toISOString().split('T')[0];
    result.isHoliday=HolidayService.isHoliday(companyId,dateStr,locationId);
    if(result.isHoliday){
      result.holidayPayEligible=PolicyEngine.getValue(companyId,'holidays.holidayPayEligible',context)??true;
    }

    return result;
  }

  // ── MISSED / MISSING PUNCH ──────────────────────────────────────
  function evaluateMissingPunchOut(companyId,{locationId,employeeId,punchInTime}){
    const context={locationId,employeeId};
    const hoursOpen=(Date.now()-new Date(punchInTime).getTime())/3600000;
    const threshold=PolicyEngine.getValue(companyId,'clockOut.missingPunchOutHours',context)??10;
    const autoEnabled=PolicyEngine.getValue(companyId,'clockOut.autoPunchOutEnabled',context)??false;
    const autoThreshold=PolicyEngine.getValue(companyId,'clockOut.autoPunchOutAfterHours',context)??14;
    return{
      isOverdue:hoursOpen>=threshold,
      hoursOpen,
      shouldAutoPunchOut:autoEnabled&&hoursOpen>=autoThreshold,
      reminderEligible:hoursOpen>=threshold,
    };
  }

  // ── OVERTIME CALCULATION ─────────────────────────────────────────
  // Given hours worked so far this day/week, returns how those hours
  // split across regular/overtime/double-overtime, honoring weekend
  // and night-shift multipliers from policy.
  function calculateOvertimeSplit(companyId,{dailyHoursWorked,weeklyHoursWorked,isWeekend,isNightShift,isHoliday},context={}){
    const th=PolicyEngine.overtimeThresholds(companyId,context);
    let regular=Math.min(dailyHoursWorked,th.dailyHours);
    let overtime=Math.max(0,Math.min(dailyHoursWorked,th.doubleHours)-th.dailyHours);
    let doubleOT=Math.max(0,dailyHoursWorked-th.doubleHours);

    let multiplier=1;
    if(isHoliday)multiplier=Math.max(multiplier,PolicyEngine.getValue(companyId,'holidays.holidayPayMultiplier',context)??2);
    else if(isWeekend)multiplier=Math.max(multiplier,PolicyEngine.getValue(companyId,'weekend.weekendPayMultiplier',context)??1.25);
    if(isNightShift)multiplier=Math.max(multiplier,PolicyEngine.getValue(companyId,'nightShift.payMultiplier',context)??1.15);

    return{
      regularHours:regular,overtimeHours:overtime,doubleOvertimeHours:doubleOT,
      appliedMultiplier:multiplier,
      weeklyOvertimeTriggered:weeklyHoursWorked>th.weeklyHours,
      requiresApproval:th.requiresApproval&&(overtime>0||doubleOT>0),
    };
  }

  // ── BREAK EVALUATION ──────────────────────────────────────────────
  function evaluateBreak(companyId,breakMinutes,context={}){
    const cfg=PolicyEngine.breakConfig(companyId,context);
    const issues=[];
    if(breakMinutes<cfg.minMinutes)issues.push(`Break shorter than the minimum ${cfg.minMinutes} minutes.`);
    if(breakMinutes>cfg.maxMinutes)issues.push(`Break longer than the maximum ${cfg.maxMinutes} minutes.`);
    return{
      valid:issues.length===0,issues,
      deductFromWorkedHours:cfg.autoDeduct,
      minutesToDeduct:cfg.autoDeduct?breakMinutes:0,
    };
  }

  return{evaluatePunch,evaluateMissingPunchOut,calculateOvertimeSplit,evaluateBreak};
})();
