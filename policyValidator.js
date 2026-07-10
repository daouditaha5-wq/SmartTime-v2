/* ══════════════════════════════════════════════════════════════════
   SmartTime — policyValidator.js
   ══════════════════════════════════════════════════════════════════
   Validates a policy object BEFORE it's saved. Every rule here is a
   pure function (policy) => Issue[] | null, run together by
   PolicyValidator.validate(policy). This is what lets policyUI.js
   warn an administrator "Minimum break (30 min) exceeds maximum break
   (15 min)" instead of silently saving an impossible configuration.

   Issue shape: { field, severity: 'error'|'warning', message }
   'error' blocks saving; 'warning' allows saving but flags a risk.
   ══════════════════════════════════════════════════════════════════ */

const PolicyValidator=(function(){

  const RULES=[];
  function registerRule(name,fn){RULES.push({name,fn});}

  // ── WORKING HOURS ────────────────────────────────────────────────
  registerRule('working_hours_bounds',(p)=>{
    const wh=p.workingHours||{};
    const issues=[];
    if(wh.minHours!=null&&wh.maxDailyHours!=null&&wh.minHours>wh.maxDailyHours)
      issues.push({field:'workingHours.minHours',severity:'error',message:'Minimum hours cannot exceed maximum daily hours.'});
    if(wh.dailyExpectedHours!=null&&wh.maxDailyHours!=null&&wh.dailyExpectedHours>wh.maxDailyHours)
      issues.push({field:'workingHours.dailyExpectedHours',severity:'error',message:'Expected daily hours cannot exceed maximum daily hours.'});
    if(wh.weeklyExpectedHours!=null&&wh.maxWeeklyHours!=null&&wh.weeklyExpectedHours>wh.maxWeeklyHours)
      issues.push({field:'workingHours.weeklyExpectedHours',severity:'error',message:'Expected weekly hours cannot exceed maximum weekly hours.'});
    if(wh.dailyExpectedHours!=null&&wh.weeklyExpectedHours!=null&&wh.dailyExpectedHours*7<wh.weeklyExpectedHours)
      issues.push({field:'workingHours.weeklyExpectedHours',severity:'warning',message:'Weekly expected hours is higher than 7× the daily expected hours — double check this is intentional.'});
    if(wh.gracePeriodBeforeMin!=null&&wh.gracePeriodBeforeMin<0)
      issues.push({field:'workingHours.gracePeriodBeforeMin',severity:'error',message:'Grace period before shift cannot be negative.'});
    if(wh.gracePeriodAfterMin!=null&&wh.gracePeriodAfterMin<0)
      issues.push({field:'workingHours.gracePeriodAfterMin',severity:'error',message:'Grace period after shift cannot be negative.'});
    return issues;
  });

  // ── BREAKS ───────────────────────────────────────────────────────
  registerRule('break_bounds',(p)=>{
    const b=p.breaks||{};
    const issues=[];
    if(b.minBreakMinutes!=null&&b.maxBreakMinutes!=null&&b.minBreakMinutes>b.maxBreakMinutes)
      issues.push({field:'breaks.minBreakMinutes',severity:'error',message:'Minimum break duration exceeds maximum break duration.'});
    if(b.mandatoryBreaks&&!b.minBreakMinutes)
      issues.push({field:'breaks.minBreakMinutes',severity:'warning',message:'Mandatory breaks are enabled but no minimum duration is set.'});
    if(b.autoDeduct&&b.manualApproval)
      issues.push({field:'breaks.autoDeduct',severity:'warning',message:'Automatic break deduction and manual break approval are both enabled — manual approval will have no effect while auto-deduction is on.'});
    return issues;
  });

  // ── OVERTIME ─────────────────────────────────────────────────────
  registerRule('overtime_bounds',(p)=>{
    const ot=p.overtime||{};
    const wh=p.workingHours||{};
    const issues=[];
    if(ot.dailyThresholdHours!=null&&wh.maxDailyHours!=null&&ot.dailyThresholdHours>wh.maxDailyHours)
      issues.push({field:'overtime.dailyThresholdHours',severity:'error',message:'Daily overtime threshold is higher than the maximum daily hours allowed — overtime could never trigger.'});
    if(ot.weeklyThresholdHours!=null&&wh.maxWeeklyHours!=null&&ot.weeklyThresholdHours>wh.maxWeeklyHours)
      issues.push({field:'overtime.weeklyThresholdHours',severity:'error',message:'Weekly overtime threshold is higher than the maximum weekly hours allowed — overtime could never trigger.'});
    if(ot.maxOvertimeHoursPerWeek!=null&&ot.maxOvertimeHoursPerWeek<0)
      issues.push({field:'overtime.maxOvertimeHoursPerWeek',severity:'error',message:'Maximum overtime cannot be negative.'});
    if(ot.doubleOvertimeThresholdHours!=null&&ot.dailyThresholdHours!=null&&ot.doubleOvertimeThresholdHours<=ot.dailyThresholdHours)
      issues.push({field:'overtime.doubleOvertimeThresholdHours',severity:'error',message:'Double-overtime threshold must be greater than the standard overtime threshold.'});
    return issues;
  });

  // ── CLOCK-IN / CLOCK-OUT ────────────────────────────────────────
  registerRule('clock_rules_bounds',(p)=>{
    const c=p.clockRules||{};
    const issues=[];
    if(c.punchToleranceMin!=null&&c.punchToleranceMin<0)
      issues.push({field:'clockRules.punchToleranceMin',severity:'error',message:'Punch tolerance cannot be negative.'});
    if(c.autoPunchOutAfterHours!=null&&c.autoPunchOutAfterHours<=0)
      issues.push({field:'clockRules.autoPunchOutAfterHours',severity:'error',message:'Auto punch-out threshold must be greater than zero.'});
    if(c.autoPunchOutAfterHours!=null&&p.workingHours?.maxDailyHours!=null&&c.autoPunchOutAfterHours<p.workingHours.maxDailyHours)
      issues.push({field:'clockRules.autoPunchOutAfterHours',severity:'warning',message:'Auto punch-out threshold is shorter than the maximum allowed daily hours — long legitimate shifts may be cut off automatically.'});
    return issues;
  });

  // ── GPS / GEOFENCING ─────────────────────────────────────────────
  registerRule('gps_bounds',(p)=>{
    const g=p.gps||{};
    const issues=[];
    if(g.geofenceRadiusMeters!=null&&g.geofenceRadiusMeters<=0)
      issues.push({field:'gps.geofenceRadiusMeters',severity:'error',message:'Geofence radius must be greater than zero.'});
    if(g.geofenceRadiusMeters!=null&&g.geofenceRadiusMeters<20)
      issues.push({field:'gps.geofenceRadiusMeters',severity:'warning',message:'Geofence radius under 20m may cause false rejections due to normal GPS drift on mobile devices.'});
    if(g.gpsAccuracyThresholdMeters!=null&&g.geofenceRadiusMeters!=null&&g.gpsAccuracyThresholdMeters>g.geofenceRadiusMeters)
      issues.push({field:'gps.gpsAccuracyThresholdMeters',severity:'warning',message:'Required GPS accuracy is looser than the geofence radius itself — most punches may fail accuracy checks.'});
    if(g.gpsDisabled&&g.remoteWorkAllowed===false)
      issues.push({field:'gps.gpsDisabled',severity:'warning',message:'GPS validation is disabled but remote work is not explicitly allowed — clarify intent.'});
    return issues;
  });

  // ── NFC ──────────────────────────────────────────────────────────
  registerRule('nfc_bounds',(p)=>{
    const n=p.nfc||{};
    const issues=[];
    if(n.validationTimeoutSeconds!=null&&n.validationTimeoutSeconds<=0)
      issues.push({field:'nfc.validationTimeoutSeconds',severity:'error',message:'NFC validation timeout must be greater than zero.'});
    if(n.tagExpirationDays!=null&&n.tagExpirationDays<0)
      issues.push({field:'nfc.tagExpirationDays',severity:'error',message:'Tag expiration cannot be negative.'});
    return issues;
  });

  // ── TIME-OFF ─────────────────────────────────────────────────────
  registerRule('timeoff_bounds',(p)=>{
    const t=p.timeOff||{};
    const issues=[];
    Object.entries(t.types||{}).forEach(([type,cfg])=>{
      if(cfg.maxBalance!=null&&cfg.maxBalance<0)
        issues.push({field:`timeOff.types.${type}.maxBalance`,severity:'error',message:`${type}: maximum balance cannot be negative.`});
      if(cfg.carryOverDays!=null&&cfg.maxBalance!=null&&cfg.carryOverDays>cfg.maxBalance)
        issues.push({field:`timeOff.types.${type}.carryOverDays`,severity:'warning',message:`${type}: carry-over days exceeds the maximum balance — excess carry-over would be unusable.`});
    });
    return issues;
  });

  // ── HOLIDAY ──────────────────────────────────────────────────────
  registerRule('holiday_bounds',(p)=>{
    const h=p.holidays||{};
    const issues=[];
    if(h.holidayPayMultiplier!=null&&h.holidayPayMultiplier<1)
      issues.push({field:'holidays.holidayPayMultiplier',severity:'warning',message:'Holiday pay multiplier below 1.0× is unusual — confirm this is intentional.'});
    return issues;
  });

  function validate(policy){
    const issues=[];
    RULES.forEach(({name,fn})=>{
      try{
        const result=fn(policy)||[];
        result.forEach(i=>issues.push({...i,rule:name}));
      }catch(e){console.warn(`[PolicyValidator] Rule "${name}" threw`,e);}
    });
    return{
      valid:!issues.some(i=>i.severity==='error'),
      errors:issues.filter(i=>i.severity==='error'),
      warnings:issues.filter(i=>i.severity==='warning'),
      issues,
    };
  }

  return{registerRule,validate};
})();
