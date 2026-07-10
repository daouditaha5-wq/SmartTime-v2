/* ══════════════════════════════════════════════════════════════════
   SmartTime — policyEngine.js
   ══════════════════════════════════════════════════════════════════
   THE PUBLIC FACADE. Every other module in SmartTime that wants a
   policy value talks to PolicyEngine, never to PolicyService or
   PolicyInheritance directly. This is the one file whose API is meant
   to be a long-term stable contract:

     PolicyEngine.getEffectivePolicy(companyId, {locationId, employeeId})
     PolicyEngine.getValue(companyId, 'overtime.dailyThresholdHours', {locationId, employeeId})
     PolicyEngine.savePolicy(level, id, partial, authorEmail, companyId)

   Internally it just wires PolicyService (storage) through
   PolicyInheritance (merge) and PolicyValidator (pre-save checks) —
   see those files for the actual logic.
   ══════════════════════════════════════════════════════════════════ */

const PolicyEngine=(function(){

  // Resolve the full effective policy for a context. Any of
  // locationId/employeeId may be omitted — you get however many
  // levels of the cascade actually apply.
  function getEffectivePolicy(companyId,{locationId,employeeId}={}){
    const levels={
      platform:PolicyService.getPolicy('platform'),
      company:companyId?PolicyService.getPolicy('company',companyId):null,
      location:locationId?PolicyService.getPolicy('location',locationId):null,
      employee:employeeId?PolicyService.getPolicy('employee',employeeId):null,
    };
    return PolicyInheritance.resolve(levels); // {value, sources}
  }

  // Convenience single-value accessor — the call most integration
  // points actually want ("what's the late tolerance for this punch")
  // without needing the whole resolved tree.
  function getValue(companyId,dottedPath,context={}){
    const{value}=getEffectivePolicy(companyId,context);
    return PolicyInheritance.getPath(value,dottedPath);
  }

  function whichLevelSet(companyId,dottedPath,context={}){
    const{sources}=getEffectivePolicy(companyId,context);
    return sources[dottedPath]||'platform';
  }

  // Validates THEN saves — never allow a policy with error-level
  // issues to be persisted. Returns the validation result either way
  // so the UI can show warnings even on a successful save.
  function savePolicy(level,id,partialPolicy,authorEmail,companyIdForAudit){
    // Validate against what the FULL effective policy would look like
    // with this change applied, not the partial in isolation — a
    // partial company override might only set `overtime.dailyThresholdHours`,
    // and validating it needs the resolved workingHours.maxDailyHours too.
    const previewLevels={
      platform:PolicyService.getPolicy('platform'),
      company:level==='company'?partialPolicy:PolicyService.getPolicy('company',companyIdForAudit),
      location:level==='location'?partialPolicy:null,
      employee:level==='employee'?partialPolicy:null,
    };
    const{value:preview}=PolicyInheritance.resolve(previewLevels);
    const validation=PolicyValidator.validate(preview);
    if(!validation.valid){
      return{saved:false,validation};
    }
    PolicyService.savePolicy(level,id,partialPolicy,authorEmail,companyIdForAudit);
    return{saved:true,validation};
  }

  function deleteOverride(level,id,authorEmail,companyIdForAudit){
    return PolicyService.deletePolicyOverride(level,id,authorEmail,companyIdForAudit);
  }

  // ══════════════════════════════════════════════════════════════
  // ATTENDANCE-FACING HELPERS
  // These are the small, focused questions Attendance/Scheduling code
  // actually needs answered — built on getValue() so every module
  // asks the same engine the same way instead of re-implementing
  // "is this late" math with its own hardcoded threshold.
  // ══════════════════════════════════════════════════════════════
  function isLatePunch(companyId,scheduledStartMin,actualMin,context={}){
    const graceMin=getValue(companyId,'workingHours.gracePeriodAfterMin',context)??10;
    return actualMin>scheduledStartMin+graceMin;
  }
  function isEarlyPunch(companyId,scheduledStartMin,actualMin,context={}){
    const graceMin=getValue(companyId,'workingHours.gracePeriodBeforeMin',context)??15;
    return actualMin<scheduledStartMin-graceMin;
  }
  function overtimeThresholds(companyId,context={}){
    return{
      dailyHours:getValue(companyId,'overtime.dailyThresholdHours',context)??8,
      weeklyHours:getValue(companyId,'overtime.weeklyThresholdHours',context)??40,
      doubleHours:getValue(companyId,'overtime.doubleOvertimeThresholdHours',context)??12,
      requiresApproval:getValue(companyId,'overtime.requireManagerApproval',context)??true,
    };
  }
  function geofenceConfig(companyId,context={}){
    return{
      required:getValue(companyId,'gps.gpsRequired',context)??true,
      radiusMeters:getValue(companyId,'gps.geofenceRadiusMeters',context)??150,
      accuracyThresholdMeters:getValue(companyId,'gps.gpsAccuracyThresholdMeters',context)??50,
      remoteWorkAllowed:getValue(companyId,'gps.remoteWorkAllowed',context)??false,
    };
  }
  function breakConfig(companyId,context={}){
    return{
      autoDeduct:getValue(companyId,'breaks.autoDeduct',context)??false,
      minMinutes:getValue(companyId,'breaks.minBreakMinutes',context)??5,
      maxMinutes:getValue(companyId,'breaks.maxBreakMinutes',context)??60,
      mandatory:getValue(companyId,'breaks.mandatoryBreaks',context)??false,
    };
  }

  return{
    getEffectivePolicy,getValue,whichLevelSet,savePolicy,deleteOverride,
    isLatePunch,isEarlyPunch,overtimeThresholds,geofenceConfig,breakConfig,
  };
})();
