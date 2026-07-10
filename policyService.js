/* ══════════════════════════════════════════════════════════════════
   SmartTime — policyService.js
   ══════════════════════════════════════════════════════════════════
   Storage + versioning + audit layer for policies at every
   inheritance level (platform/company/location/employee). This file
   owns persistence; policyInheritance.js owns the merge algorithm;
   policyEngine.js (next file) is the public facade that combines them
   for callers elsewhere in SmartTime.

   Storage keys (st6_* = Workforce Policies module's own namespace,
   zero collision with st2_/st3_/st4_/st5_ from prior modules):
     st6_policy_platform          — single platform-default policy object
     st6_policy_company_<id>      — one company's policy overrides
     st6_policy_location_<id>     — one location's policy overrides
     st6_policy_employee_<id>     — one employee's exception overrides
     st6_policy_versions_<scope>  — version history per scope key above
     st6_policy_audit_<companyId> — audit log entries
   ══════════════════════════════════════════════════════════════════ */

const PolicyService=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));psSbSync(k,v);}
  function _uid(p='pol'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}

  // ── SUPABASE DUAL-WRITE (same established pattern) ────────────────
<<<<<<< HEAD
  // Uses the centralized SupabaseConfig (supabase-config.js) rather than its own init block.
  const psSbClient=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getClient():null;
  const psSbEnabled=!!psSbClient;
=======
  const PS_SB_CONFIG={url:window.SMARTTIME_SUPABASE_URL||'',key:window.SMARTTIME_SUPABASE_KEY||''};
  let psSbClient=null,psSbEnabled=false;
  (function initPsSb(){
    if(!PS_SB_CONFIG.url||!PS_SB_CONFIG.key)return;
    if(typeof window.supabase==='undefined'){console.warn('[PolicyService] Supabase SDK not loaded — local-only mode.');return;}
    try{psSbClient=window.supabase.createClient(PS_SB_CONFIG.url,PS_SB_CONFIG.key);psSbEnabled=true;}
    catch(e){console.warn('[PolicyService] Supabase init failed, local-only mode.',e);}
  })();
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
  async function psSbSync(key,value){
    if(!psSbEnabled)return;
    // Policy rows are keyed by scope, not a simple array-of-rows table,
    // so this upserts a single row per storage key rather than batching.
    try{
      if(key.startsWith('st6_policy_versions_')||key.startsWith('st6_policy_audit_'))return; // synced via explicit log functions below
      const{error}=await psSbClient.from('workforce_policies').upsert({storage_key:key,payload:value,updated_at:new Date().toISOString()},{onConflict:'storage_key'});
      if(error)throw error;
    }catch(e){console.warn('[PolicyService] Supabase sync failed',e);}
  }

  // ══════════════════════════════════════════════════════════════
  // PLATFORM DEFAULTS — every field every module can rely on existing,
  // even before a company has configured anything. This is the "always
  // works with zero setup" bottom of the inheritance stack.
  // ══════════════════════════════════════════════════════════════
  function platformDefaults(){
    return{
      generalAttendance:{
        requirePunchForShift:true,allowUnscheduledPunch:true,timezone:'America/Toronto',
      },
      workingHours:{
        dailyExpectedHours:8,weeklyExpectedHours:40,maxDailyHours:12,maxWeeklyHours:60,
        minHours:0,shiftDurationMinutes:480,scheduleType:'fixed', // fixed|flexible|split|rotating
        gracePeriodBeforeMin:15,gracePeriodAfterMin:10,
      },
      breaks:{
        paidBreaksAllowed:true,unpaidBreaksAllowed:true,mealBreakMinutes:30,coffeeBreakMinutes:15,
        mandatoryBreaks:false,autoDeduct:false,manualApproval:false,
        minBreakMinutes:5,maxBreakMinutes:60,reminderEnabled:true,reminderAfterHours:5,
      },
      overtime:{
        dailyThresholdHours:8,weeklyThresholdHours:40,
        doubleOvertimeThresholdHours:12,weekendOvertimeMultiplier:1.5,holidayOvertimeMultiplier:2,
        nightOvertimeMultiplier:1.25,requireManagerApproval:true,autoApprove:false,
        maxOvertimeHoursPerWeek:20,standardMultiplier:1.5,
      },
      nightShift:{
        enabled:true,startTime:'22:00',endTime:'06:00',payMultiplier:1.15,
      },
      weekend:{
        weekendDays:['saturday','sunday'],weekendPayMultiplier:1.25,
      },
      clockIn:{
        earlyPunchAllowedMin:30,latePunchToleranceMin:10,missedPunchAction:'flag', // flag|block|autocreate
      },
      clockOut:{
        missingPunchOutHours:10,autoPunchOutEnabled:false,autoPunchOutAfterHours:14,
        forgottenPunchReminderEnabled:true,
      },
      clockRules:{
        duplicatePreventionSeconds:120,allowManualCorrections:true,punchToleranceMin:10,
        autoPunchOutAfterHours:14,
      },
      gps:{
        gpsRequired:true,geofenceRadiusMeters:150,gpsAccuracyThresholdMeters:50,
        remoteWorkAllowed:false,fieldEmployeeMode:false,gpsDisabled:false,locationExceptions:[],
      },
      nfc:{
        multipleTagsPerLocation:true,tagExpirationDays:0,validationTimeoutSeconds:8,
        offlineBehavior:'queue', // queue|reject|allow_unverified
        lostTagWorkflow:'deactivate_reissue',
      },
      approvals:{
        leaveRequiresApproval:true,overtimeRequiresApproval:true,punchEditRequiresApproval:true,
        scheduleChangeRequiresApproval:false,
      },
      timeOff:{
        types:{
          vacation:{accrualDaysPerYear:15,maxBalance:30,carryOverDays:5,requiresApproval:true},
          sick:{accrualDaysPerYear:10,maxBalance:20,carryOverDays:0,requiresApproval:false},
          personal:{accrualDaysPerYear:5,maxBalance:10,carryOverDays:0,requiresApproval:true},
          unpaid:{accrualDaysPerYear:0,maxBalance:365,carryOverDays:0,requiresApproval:true},
          emergency:{accrualDaysPerYear:3,maxBalance:5,carryOverDays:0,requiresApproval:false},
          parental:{accrualDaysPerYear:0,maxBalance:120,carryOverDays:0,requiresApproval:true},
        },
        blackoutDates:[],
      },
      holidays:{
        holidayPayEligible:true,holidayPayMultiplier:2,holidayOvertimeStacks:true,
      },
      compliance:{
        country:'CA',profile:'canada_standard', // see holidayService.js COUNTRY_PROFILES
      },
      payroll:{ // foundation only — no payroll module exists yet
        payPeriod:'biweekly',roundingRuleMinutes:0,
      },
    };
  }

  // ── SCOPE KEY BUILDERS ─────────────────────────────────────────
  function scopeKey(level,id){
    if(level==='platform')return'st6_policy_platform';
    return `st6_policy_${level}_${id}`;
  }

  // ── CRUD ──────────────────────────────────────────────────────
  function getPolicy(level,id){
    if(level==='platform')return _get(scopeKey('platform'))||platformDefaults();
    return _get(scopeKey(level,id)); // null if no override exists at this level — expected/normal
  }

  function savePolicy(level,id,newPolicyPartial,authorEmail,companyIdForAudit){
    const key=scopeKey(level,id);
    const previous=_get(key);
    _saveVersion(key,previous,authorEmail);
    _set(key,newPolicyPartial);
    logAudit(companyIdForAudit||id,{
      action:'policy_updated',level,scopeId:id,author:authorEmail,
      summary:`${level} policy ${previous?'updated':'created'}`,
    });
    return newPolicyPartial;
  }

  function deletePolicyOverride(level,id,authorEmail,companyIdForAudit){
    const key=scopeKey(level,id);
    const previous=_get(key);
    if(!previous)return; // nothing to remove
    _saveVersion(key,previous,authorEmail);
    localStorage.removeItem(key);
    logAudit(companyIdForAudit||id,{action:'policy_override_removed',level,scopeId:id,author:authorEmail,summary:`${level} override removed — now inherits from the level above`});
  }

  // ── VERSIONING ────────────────────────────────────────────────
  function _saveVersion(scopeKeyStr,snapshot,authorEmail){
    if(snapshot===null||snapshot===undefined)return; // nothing existed before — no version to record
    const vKey='st6_policy_versions_'+scopeKeyStr;
    const versions=_get(vKey)||[];
    versions.push({id:_uid('v'),snapshot,author:authorEmail||'system',createdAt:new Date().toISOString()});
    _set(vKey,versions.slice(-50)); // keep last 50 versions per scope
  }
  function getVersionHistory(level,id){
    const key=scopeKey(level,id);
    return (_get('st6_policy_versions_'+key)||[]).slice().reverse();
  }
  function rollback(level,id,versionId,authorEmail,companyIdForAudit){
    const history=getVersionHistory(level,id);
    const target=history.find(v=>v.id===versionId);
    if(!target)throw new Error('Version not found');
    const key=scopeKey(level,id);
    const current=_get(key);
    _saveVersion(key,current,authorEmail); // the pre-rollback state becomes a recoverable version too
    _set(key,target.snapshot);
    logAudit(companyIdForAudit||id,{action:'policy_rollback',level,scopeId:id,author:authorEmail,summary:`${level} policy rolled back to version from ${target.createdAt}`});
    return target.snapshot;
  }

  // ── AUDIT LOG ─────────────────────────────────────────────────
  function logAudit(companyId,entry){
    const key='st6_policy_audit_'+companyId;
    const logs=_get(key)||[];
    logs.unshift({id:_uid('aud'),companyId,...entry,at:new Date().toISOString()});
    _set(key,logs.slice(0,500));
    // audit log rows sync individually rather than the whole-object upsert path
    if(psSbEnabled){
      try{psSbClient.from('policy_audit_logs').insert({id:logs[0].id,company_id:companyId,action:entry.action,level:entry.level,scope_id:entry.scopeId,author:entry.author,summary:entry.summary,at:logs[0].at}).then(()=>{});}
      catch(e){console.warn('[PolicyService] Audit sync failed',e);}
    }
  }
  function getAuditLog(companyId,limit=100){
    return (_get('st6_policy_audit_'+companyId)||[]).slice(0,limit);
  }

  return{
    platformDefaults,scopeKey,getPolicy,savePolicy,deletePolicyOverride,
    getVersionHistory,rollback,logAudit,getAuditLog,
  };
})();
