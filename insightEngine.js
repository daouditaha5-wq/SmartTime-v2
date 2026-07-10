/* ══════════════════════════════════════════════════════════════════
   SmartTime — insightEngine.js
   ══════════════════════════════════════════════════════════════════
   Foundation for AI-ready workforce insights. Per the brief: this is
   explicitly NOT an AI integration — it's the architecture an AI
   layer would plug into later, built and proven with deterministic
   rules today.

   Design: every insight is produced by a small "rule" function with
   signature (context) => Insight[] | null. Rules are registered once
   and run together by runAll(context). This shape is intentionally
   identical to what an LLM-backed rule would look like — a future
   AI rule is just another function pushed into REGISTERED_RULES that
   happens to call an API instead of doing arithmetic, and it needs
   nothing else in this file to change.

   Insight shape:
     { id, companyId, category, severity, title, detail, metric, createdAt }
   ══════════════════════════════════════════════════════════════════ */

const InsightEngine=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));AnalyticsSvc.syncToSupabase(k,v);}
  function _uid(p='ins'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}
  const LOG_KEY='st5_insight_logs';

  // ── RULE REGISTRY ───────────────────────────────────────────────
  const REGISTERED_RULES=[];
  function registerRule(name,fn){REGISTERED_RULES.push({name,fn});}

  // ── BUILT-IN RULES (deterministic, all pure functions over AnalyticsSvc) ──
  registerRule('attendance_trend',(ctx)=>{
    const{companyId}=ctx;
    const history=AnalyticsSvc.getMetricHistory(companyId,14);
    if(history.length<2)return null;
    const recent=history[history.length-1];
    const prior=history[0];
    const delta=recent.attendanceRate-prior.attendanceRate;
    if(Math.abs(delta)<5)return null;
    return[{
      category:'attendance',severity:delta<0?'warning':'positive',
      title:`Attendance ${delta<0?'decreased':'increased'} ${Math.abs(delta)}%`,
      detail:`Attendance rate moved from ${prior.attendanceRate}% to ${recent.attendanceRate}% over the last ${history.length} tracked day(s).`,
      metric:{delta,from:prior.attendanceRate,to:recent.attendanceRate},
    }];
  });

  registerRule('location_overtime_outlier',(ctx)=>{
    const{companyId,startDate,endDate}=ctx;
    const locs=AnalyticsSvc.locationComparison(companyId,startDate,endDate);
    if(locs.length<2)return null;
    const avgHours=locs.reduce((a,l)=>a+l.laborHours,0)/locs.length;
    const outliers=locs.filter(l=>avgHours>0&&l.laborHours>avgHours*1.3);
    return outliers.map(l=>({
      category:'schedule',severity:'warning',
      title:`${l.location.name} has higher labor hours than average`,
      detail:`${l.location.name} logged ${AnalyticsSvc.fmtH(l.laborHours)}h vs a ${AnalyticsSvc.fmtH(avgHours)}h company average across locations.`,
      metric:{locationId:l.location.id,hours:l.laborHours,avg:avgHours},
    }));
  });

  registerRule('chronic_lateness',(ctx)=>{
    const{companyId,startDate,endDate}=ctx;
    const emps=AnalyticsSvc.allEmployees(companyId).filter(e=>e.status==='active');
    const flagged=[];
    emps.forEach(e=>{
      const rel=AnalyticsSvc.employeeReliability(e.id,startDate,endDate);
      if(rel.shiftCount>=3&&rel.lateCount/rel.shiftCount>=0.4){
        flagged.push({emp:e,rel});
      }
    });
    return flagged.map(f=>({
      category:'attendance',severity:'warning',
      title:`${f.emp.name} frequently arrives late`,
      detail:`Late for ${f.rel.lateCount} of ${f.rel.shiftCount} scheduled shifts in this period (${Math.round(f.rel.lateCount/f.rel.shiftCount*100)}%).`,
      metric:{employeeId:f.emp.id,lateCount:f.rel.lateCount,shiftCount:f.rel.shiftCount},
    }));
  });

  registerRule('schedule_coverage_risk',(ctx)=>{
    const{companyId,startDate,endDate}=ctx;
    const sched=AnalyticsSvc.scheduleAnalytics(companyId,startDate,endDate);
    if(sched.uncoveredShifts===0)return null;
    return[{
      category:'schedule',severity:sched.uncoveredShifts>=3?'critical':'warning',
      title:'Schedule coverage risk detected',
      detail:`${sched.uncoveredShifts} scheduled shift(s) in this period had no employee show up — coverage gaps that likely affected operations.`,
      metric:{uncoveredShifts:sched.uncoveredShifts},
    }];
  });

  registerRule('overtime_spike',(ctx)=>{
    const{companyId,startDate,endDate}=ctx;
    const prod=AnalyticsSvc.productivityKPIs(companyId,startDate,endDate);
    if(prod.overtimeHours<8)return null;
    return[{
      category:'productivity',severity:prod.overtimeHours>=20?'critical':'warning',
      title:`${AnalyticsSvc.fmtH(prod.overtimeHours)}h of overtime this period`,
      detail:`Overtime hours are trending high across the team — consider reviewing schedule coverage or staffing levels.`,
      metric:{overtimeHours:prod.overtimeHours},
    }];
  });

  registerRule('missing_punches',(ctx)=>{
    const{companyId,startDate,endDate}=ctx;
    const att=AnalyticsSvc.attendanceKPIs(companyId,startDate,endDate);
    if(att.missingPunches===0)return null;
    return[{
      category:'attendance',severity:att.missingPunches>=5?'critical':'warning',
      title:`${att.missingPunches} missing punch record(s)`,
      detail:`${att.missingPunches} scheduled shift(s) in this period have no attendance record at all — worth a manual check.`,
      metric:{missingPunches:att.missingPunches},
    }];
  });

  // ── RUNNER ──────────────────────────────────────────────────────
  function runAll(context){
    const insights=[];
    REGISTERED_RULES.forEach(({name,fn})=>{
      try{
        const result=fn(context);
        if(result)result.forEach(r=>insights.push({id:_uid(),companyId:context.companyId,createdAt:new Date().toISOString(),ruleName:name,...r}));
      }catch(e){console.warn(`[InsightEngine] Rule "${name}" failed`,e);}
    });
    logInsights(context.companyId,insights);
    return insights.sort((a,b)=>{
      const sev={critical:0,warning:1,positive:2};
      return (sev[a.severity]??1)-(sev[b.severity]??1);
    });
  }

  function logInsights(companyId,insights){
    const logs=_get(LOG_KEY)||[];
    insights.forEach(i=>logs.unshift(i));
    _set(LOG_KEY,logs.slice(0,500));
  }
  function getLoggedInsights(companyId,limit=50){
    return (_get(LOG_KEY)||[]).filter(i=>i.companyId===companyId).slice(0,limit);
  }

  // ── FUTURE AI EXTENSION POINT ───────────────────────────────────
  // A real AI rule would be registered exactly like the ones above:
  //
  //   registerRule('ai_narrative_summary', async (ctx) => {
  //     const payload = { workforce: AnalyticsSvc.workforceOverview(ctx.companyId), ... };
  //     const response = await fetch('/api/ai-insights', {method:'POST', body: JSON.stringify(payload)});
  //     return (await response.json()).insights;
  //   });
  //
  // No other change to this file, runAll(), or any caller would be
  // needed — this is the entire point of the rule-registry shape.

  return{registerRule,runAll,getLoggedInsights};
})();
