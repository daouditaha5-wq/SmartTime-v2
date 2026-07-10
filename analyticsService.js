/* ══════════════════════════════════════════════════════════════════
   SmartTime — analyticsService.js
   ══════════════════════════════════════════════════════════════════
   Pure computation layer. Every function here takes plain data
   (arrays/objects already in memory) and returns numbers or plain
   objects — no DOM access, no rendering. This is deliberate: it's
   what analyticsDashboard.js, reportsService.js, and insightEngine.js
   all build on, and it's what a future server-side job (or the AI
   layer insightEngine.js is a foundation for) could reuse unchanged.

   Reads the SAME existing keys the Attendance/Scheduling/Multi-Tenant
   modules already own (st2_*, st3_*) — read-only, never writes to
   them, and defines its own st5_* namespace for anything analytics
   itself needs to persist (computed snapshots, insight logs).
   ══════════════════════════════════════════════════════════════════ */

const AK={ // st5_* = Analytics module's own keys
  EVENTS:'st5_analytics_events', REPORTS:'st5_reports',
  INSIGHT_LOGS:'st5_insight_logs', METRICS:'st5_performance_metrics',
};

// ── SUPABASE DUAL-WRITE ────────────────────────────────────────────
// Same non-breaking contract as every other module: local write is
// the source of truth and always happens; the Supabase mirror is
// best-effort and silently inert with no project configured.
<<<<<<< HEAD
// Uses the centralized SupabaseConfig (supabase-config.js) rather than its own init block.
const anSbClient=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getClient():null;
const anSbEnabled=!!anSbClient;
=======
const AN_SB_CONFIG={url:window.SMARTTIME_SUPABASE_URL||'',key:window.SMARTTIME_SUPABASE_KEY||''};
let anSbClient=null,anSbEnabled=false;
(function initAnSb(){
  if(!AN_SB_CONFIG.url||!AN_SB_CONFIG.key)return;
  if(typeof window.supabase==='undefined'){console.warn('[AnalyticsSvc] Supabase SDK not loaded — local-only mode.');return;}
  try{anSbClient=window.supabase.createClient(AN_SB_CONFIG.url,AN_SB_CONFIG.key);anSbEnabled=true;}
  catch(e){console.warn('[AnalyticsSvc] Supabase init failed, local-only mode.',e);}
})();
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
const AN_SB_TABLES={};
AN_SB_TABLES[AK.EVENTS]='analytics_events';AN_SB_TABLES[AK.REPORTS]='reports';
AN_SB_TABLES[AK.INSIGHT_LOGS]='insight_logs';AN_SB_TABLES[AK.METRICS]='performance_metrics';
async function anSbSync(key,rows){
  if(!anSbEnabled)return;
  const table=AN_SB_TABLES[key];if(!table||!Array.isArray(rows))return;
  try{const{error}=await anSbClient.from(table).upsert(rows);if(error)throw error;}
  catch(e){console.warn(`[AnalyticsSvc] Supabase sync failed for "${table}"`,e);}
}

const AnalyticsSvc=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));anSbSync(k,v);}
  function _uid(p='an'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}

  // ── SOURCE DATA READERS (existing modules' data, read-only) ───────
  function allEmployees(companyId){
    const emps=_get('st2_emp')||[];
    if(!companyId)return emps;
    const members=_get('st3_members')||[];
    const memberEmails=new Set(members.filter(m=>m.companyId===companyId).map(m=>m.email));
    return emps.filter(e=>memberEmails.has(e.email));
  }
  function allSessions(){return _get('st2_sess')||[];}
  function allShifts(){return _get('st2_shifts')||[];}
  function allLeave(){return _get('st2_leave')||[];}
  function allLocations(companyId){
    const locs=_get('st3_locations')||[];
    return companyId?locs.filter(l=>l.companyId===companyId):locs;
  }
  function activePunch(empId){return _get('st2_punch_'+empId);}
  function empSessions(empId){return allSessions().filter(s=>s.employeeId===empId&&s.status==='OUT');}
  function t2m(t){if(!t)return 0;const[h,m]=t.split(':').map(Number);return h*60+m;}
  function fmtH(h){if(!h||isNaN(h))return'0:00';const hh=Math.floor(Math.abs(h));const mm=Math.round((Math.abs(h)-hh)*60);return`${hh}:${String(mm).padStart(2,'0')}`;}
  function today(){return new Date().toISOString().split('T')[0];}
  function wkStart(d){const dd=new Date(d);const day=dd.getDay();dd.setDate(dd.getDate()-day+(day===0?-6:1));dd.setHours(0,0,0,0);return dd;}
  function dateRange(start,end){
    const days=[];const d=new Date(start);const e=new Date(end);
    while(d<=e){days.push(d.toISOString().split('T')[0]);d.setDate(d.getDate()+1);}
    return days;
  }
  function inRange(dateStr,start,end){return dateStr>=start&&dateStr<=end;}

  // ══════════════════════════════════════════════════════════════
  // 1. EXECUTIVE DASHBOARD KPIs
  // ══════════════════════════════════════════════════════════════
  function workforceOverview(companyId){
    const emps=allEmployees(companyId).filter(e=>e.status==='active');
    const activeNow=emps.filter(e=>{const p=activePunch(e.id);return p&&p.status==='IN';});
    const shifts=allShifts().filter(s=>s.date===today()&&s.status!=='canceled'&&s.status!=='draft');
    const sessions=allSessions();
    const absentToday=shifts.filter(sh=>{
      const nowMin=new Date().getHours()*60+new Date().getMinutes();
      if(nowMin<t2m(sh.endTime))return false;
      const punched=sessions.some(s=>s.employeeId===sh.employeeId&&s.punchInTime.startsWith(today()))||(()=>{const p=activePunch(sh.employeeId);return p&&p.punchInTime.startsWith(today());})();
      return !punched;
    }).length;
    return{
      totalEmployees:emps.length,
      activeEmployees:emps.length, // status==='active' already applied
      workingNow:activeNow.length,
      absentToday,
      locations:allLocations(companyId).length,
    };
  }

  function attendanceKPIs(companyId,startDate,endDate){
    const emps=allEmployees(companyId);
    const empIds=new Set(emps.map(e=>e.id));
    const shifts=allShifts().filter(s=>empIds.has(s.employeeId)&&s.status!=='canceled'&&s.status!=='draft'&&inRange(s.date,startDate,endDate));
    const sessions=allSessions().filter(s=>empIds.has(s.employeeId)&&s.status==='OUT'&&inRange(s.punchInTime.slice(0,10),startDate,endDate));

    let onTime=0,late=0,earlyLeave=0,missing=0,totalHrs=0;
    const todayStr=today();
    shifts.forEach(sh=>{
      const shiftOver=sh.date<todayStr||(sh.date===todayStr&&(new Date().getHours()*60+new Date().getMinutes())>t2m(sh.endTime));
      const match=sessions.find(s=>s.employeeId===sh.employeeId&&s.punchInTime.startsWith(sh.date));
      if(!match){if(shiftOver)missing++;return;}
      const actualIn=new Date(match.punchInTime).getHours()*60+new Date(match.punchInTime).getMinutes();
      if(actualIn>t2m(sh.startTime)+10)late++; else onTime++;
      if(match.punchOutTime){
        const actualOut=new Date(match.punchOutTime).getHours()*60+new Date(match.punchOutTime).getMinutes();
        if(actualOut<t2m(sh.endTime)-10)earlyLeave++;
      }
    });
    sessions.forEach(s=>totalHrs+=s.totalWorkedHours);

    const totalShifts=shifts.length||1;
    return{
      attendanceRate:Math.round(((onTime+late)/totalShifts)*100),
      lateArrivalRate:Math.round((late/totalShifts)*100),
      earlyDepartureRate:Math.round((earlyLeave/totalShifts)*100),
      missingPunches:missing,
      avgWorkingHours:sessions.length?totalHrs/sessions.length:0,
      totalHours:totalHrs,
      onTimeCount:onTime,lateCount:late,earlyLeaveCount:earlyLeave,shiftCount:shifts.length,
    };
  }

  function productivityKPIs(companyId,startDate,endDate){
    const emps=allEmployees(companyId).filter(e=>e.status==='active');
    const empIds=new Set(emps.map(e=>e.id));
    const sessions=allSessions().filter(s=>empIds.has(s.employeeId)&&s.status==='OUT'&&inRange(s.punchInTime.slice(0,10),startDate,endDate));
    const totalHours=sessions.reduce((a,s)=>a+s.totalWorkedHours,0);
    // Overtime: hours beyond 40/week per employee, summed across the range's weeks
    let overtimeHours=0;
    const byEmpWeek={};
    sessions.forEach(s=>{
      const wk=wkStart(new Date(s.punchInTime)).toISOString().split('T')[0];
      const key=s.employeeId+'_'+wk;
      byEmpWeek[key]=(byEmpWeek[key]||0)+s.totalWorkedHours;
    });
    Object.values(byEmpWeek).forEach(h=>{if(h>40)overtimeHours+=(h-40);});

    const shifts=allShifts().filter(s=>empIds.has(s.employeeId)&&s.status!=='canceled'&&s.status!=='draft'&&inRange(s.date,startDate,endDate));
    let adherent=0;
    shifts.forEach(sh=>{
      const match=sessions.find(s=>s.employeeId===sh.employeeId&&s.punchInTime.startsWith(sh.date));
      if(match){
        const actualIn=new Date(match.punchInTime).getHours()*60+new Date(match.punchInTime).getMinutes();
        if(Math.abs(actualIn-t2m(sh.startTime))<=10)adherent++;
      }
    });
    return{
      totalHours,
      avgHoursPerEmployee:emps.length?totalHours/emps.length:0,
      overtimeHours,
      scheduleAdherence:shifts.length?Math.round((adherent/shifts.length)*100):100,
    };
  }

  // ══════════════════════════════════════════════════════════════
  // 2. ATTENDANCE ANALYTICS — daily / weekly / monthly
  // ══════════════════════════════════════════════════════════════
  function dailyView(companyId,dateStr){
    const emps=allEmployees(companyId).filter(e=>e.status==='active');
    const shifts=allShifts().filter(s=>s.date===dateStr&&s.status!=='canceled'&&s.status!=='draft');
    const sessions=allSessions().filter(s=>s.punchInTime.startsWith(dateStr));
    const nowMin=dateStr===today()?(new Date().getHours()*60+new Date().getMinutes()):1440;

    const worked=[],late=[],absent=[],forgotPunch=[];
    shifts.forEach(sh=>{
      const emp=emps.find(e=>e.id===sh.employeeId);if(!emp)return;
      const match=sessions.find(s=>s.employeeId===sh.employeeId)||(()=>{const p=activePunch(sh.employeeId);return p&&p.punchInTime.startsWith(dateStr)?p:null;})();
      if(match){
        worked.push({emp,shift:sh,session:match});
        const actualIn=new Date(match.punchInTime).getHours()*60+new Date(match.punchInTime).getMinutes();
        if(actualIn>t2m(sh.startTime)+10)late.push({emp,shift:sh,minutesLate:actualIn-t2m(sh.startTime)});
        if(match.status==='IN'&&nowMin>t2m(sh.endTime)+120)forgotPunch.push({emp,shift:sh});
      }else if(nowMin>t2m(sh.endTime)){
        absent.push({emp,shift:sh});
      }
    });
    return{worked,late,absent,forgotPunch};
  }

  function weeklyView(companyId,weekStartStr){
    const ws=new Date(weekStartStr);
    const days=[];for(let i=0;i<7;i++){const d=new Date(ws);d.setDate(ws.getDate()+i);days.push(d.toISOString().split('T')[0]);}
    const perDay=days.map(d=>{
      const kpi=attendanceKPIs(companyId,d,d);
      return{date:d,attendanceRate:kpi.attendanceRate,totalHours:kpi.totalHours,lateCount:kpi.lateCount};
    });
    const locations=allLocations(companyId);
    const byLocation=locations.map(loc=>{
      const emps=allEmployees(companyId).filter(e=>(loc.employeeIds||[]).includes(
        (_get('st3_members')||[]).find(m=>m.email===e.email)?.id
      ));
      const empIds=new Set(emps.map(e=>e.id));
      const sessions=allSessions().filter(s=>empIds.has(s.employeeId)&&s.status==='OUT'&&inRange(s.punchInTime.slice(0,10),days[0],days[6]));
      return{location:loc,hours:sessions.reduce((a,s)=>a+s.totalWorkedHours,0),employeeCount:emps.length};
    });
    return{perDay,byLocation};
  }

  function monthlyView(companyId,year,month){
    const start=`${year}-${String(month).padStart(2,'0')}-01`;
    const endDate=new Date(year,month,0).getDate();
    const end=`${year}-${String(month).padStart(2,'0')}-${String(endDate).padStart(2,'0')}`;
    const emps=allEmployees(companyId).filter(e=>e.status==='active');
    const scores=emps.map(e=>({emp:e,...employeeReliability(e.id,start,end)}));
    // Absence pattern: employees with repeat no-shows this month
    const shifts=allShifts().filter(s=>s.status!=='canceled'&&s.status!=='draft'&&inRange(s.date,start,end)&&s.date<=today());
    const sessions=allSessions();
    const absenceCounts={};
    shifts.forEach(sh=>{
      const nowMin=sh.date===today()?(new Date().getHours()*60+new Date().getMinutes()):1440;
      if(nowMin<t2m(sh.endTime))return;
      const punched=sessions.some(s=>s.employeeId===sh.employeeId&&s.punchInTime.startsWith(sh.date));
      if(!punched)absenceCounts[sh.employeeId]=(absenceCounts[sh.employeeId]||0)+1;
    });
    const absencePatterns=Object.entries(absenceCounts).map(([empId,count])=>({emp:emps.find(e=>e.id===empId),count})).filter(x=>x.emp).sort((a,b)=>b.count-a.count);
    return{scores:scores.sort((a,b)=>b.attendanceScore-a.attendanceScore),absencePatterns};
  }

  // ══════════════════════════════════════════════════════════════
  // 3. EMPLOYEE PERFORMANCE PROFILE
  // ══════════════════════════════════════════════════════════════
  function employeeReliability(empId,startDate,endDate){
    const shifts=allShifts().filter(s=>s.employeeId===empId&&s.status!=='canceled'&&s.status!=='draft'&&inRange(s.date,startDate,endDate));
    const sessions=allSessions().filter(s=>s.employeeId===empId&&s.status==='OUT'&&inRange(s.punchInTime.slice(0,10),startDate,endDate));
    let late=0,absent=0,onTime=0;
    const todayStr=today();
    shifts.forEach(sh=>{
      const shiftOver=sh.date<todayStr||(sh.date===todayStr&&(new Date().getHours()*60+new Date().getMinutes())>t2m(sh.endTime));
      const match=sessions.find(s=>s.punchInTime.startsWith(sh.date));
      if(!match){if(shiftOver)absent++;return;}
      const actualIn=new Date(match.punchInTime).getHours()*60+new Date(match.punchInTime).getMinutes();
      if(actualIn>t2m(sh.startTime)+10)late++; else onTime++;
    });
    const totalShifts=shifts.length||1;
    const attendanceScore=Math.round(((onTime+late)/totalShifts)*100);
    const punctualityScore=Math.round((onTime/totalShifts)*100);
    return{attendanceScore,punctualityScore,lateCount:late,absenceCount:absent,shiftCount:shifts.length};
  }

  function employeeProfile(empId,startDate,endDate){
    const emps=_get('st2_emp')||[];
    const emp=emps.find(e=>e.id===empId);if(!emp)return null;
    const sessions=allSessions().filter(s=>s.employeeId===empId&&s.status==='OUT'&&inRange(s.punchInTime.slice(0,10),startDate,endDate));
    const totalHours=sessions.reduce((a,s)=>a+s.totalWorkedHours,0);
    const reliability=employeeReliability(empId,startDate,endDate);
    // Overtime for this employee across the range's weeks
    let overtimeHours=0;
    const byWeek={};
    sessions.forEach(s=>{const wk=wkStart(new Date(s.punchInTime)).toISOString().split('T')[0];byWeek[wk]=(byWeek[wk]||0)+s.totalWorkedHours;});
    Object.values(byWeek).forEach(h=>{if(h>40)overtimeHours+=(h-40);});
    // Schedule compliance = attendanceScore proxy (already means "showed up for scheduled shifts")
    return{
      employee:emp,
      totalHours,
      attendancePercentage:reliability.attendanceScore,
      punctualityScore:reliability.punctualityScore,
      lateArrivals:reliability.lateCount,
      absences:reliability.absenceCount,
      overtimeHours,
      scheduleCompliance:reliability.attendanceScore,
      sessionCount:sessions.length,
    };
  }

  // ══════════════════════════════════════════════════════════════
  // 4. LOCATION ANALYTICS
  // ══════════════════════════════════════════════════════════════
  function locationComparison(companyId,startDate,endDate,department){
    const locations=allLocations(companyId);
    const members=_get('st3_members')||[];
    const emps=allEmployees(companyId);
    return locations.map(loc=>{
      const memberIds=new Set(loc.employeeIds||[]);
      let locEmps=emps.filter(e=>{
        const mem=members.find(m=>m.email===e.email);
        return mem&&memberIds.has(mem.id);
      });
      if(department&&department!=='all')locEmps=locEmps.filter(e=>e.department===department);
      const empIds=new Set(locEmps.map(e=>e.id));
      const sessions=allSessions().filter(s=>empIds.has(s.employeeId)&&s.status==='OUT'&&inRange(s.punchInTime.slice(0,10),startDate,endDate));
      const shifts=allShifts().filter(s=>empIds.has(s.employeeId)&&s.status!=='canceled'&&s.status!=='draft'&&inRange(s.date,startDate,endDate));
      let late=0;
      shifts.forEach(sh=>{
        const match=sessions.find(s=>s.employeeId===sh.employeeId&&s.punchInTime.startsWith(sh.date));
        if(match){const actualIn=new Date(match.punchInTime).getHours()*60+new Date(match.punchInTime).getMinutes();if(actualIn>t2m(sh.startTime)+10)late++;}
      });
      const activeNow=locEmps.filter(e=>{const p=activePunch(e.id);return p&&p.status==='IN';}).length;
      return{
        location:loc,
        employeeCount:locEmps.length,
        attendanceRate:shifts.length?Math.round(((shifts.length-late)/shifts.length)*100):100,
        laborHours:sessions.reduce((a,s)=>a+s.totalWorkedHours,0),
        lateArrivals:late,
        staffingLevel:activeNow,
      };
    });
  }

  // ══════════════════════════════════════════════════════════════
  // 5. SCHEDULE ANALYTICS
  // ══════════════════════════════════════════════════════════════
  function scheduleAnalytics(companyId,startDate,endDate){
    const emps=allEmployees(companyId);
    const empIds=new Set(emps.map(e=>e.id));
    const shifts=allShifts().filter(s=>empIds.has(s.employeeId)&&inRange(s.date,startDate,endDate));
    const activeShifts=shifts.filter(s=>s.status!=='canceled'&&s.status!=='draft');
    const sessions=allSessions().filter(s=>empIds.has(s.employeeId)&&s.status==='OUT');

    let scheduledHours=0,actualHours=0,completed=0,uncovered=0;
    activeShifts.forEach(sh=>{
      const start=t2m(sh.startTime),end=t2m(sh.endTime);
      const durH=Math.max(0,(end>start?end-start:end+1440-start)-(sh.breakDuration||0))/60;
      scheduledHours+=durH;
      const match=sessions.find(s=>s.employeeId===sh.employeeId&&s.punchInTime.startsWith(sh.date));
      if(match){actualHours+=match.totalWorkedHours;completed++;}
      else{
        const shiftOver=sh.date<today()||(sh.date===today()&&(new Date().getHours()*60+new Date().getMinutes())>end);
        if(shiftOver)uncovered++;
      }
    });
    const changedCount=shifts.filter(s=>s.status==='changed').length;
    const cancelledCount=shifts.filter(s=>s.status==='canceled').length;

    let overtimeHours=0;
    const byEmpWeek={};
    sessions.filter(s=>inRange(s.punchInTime.slice(0,10),startDate,endDate)).forEach(s=>{
      const wk=wkStart(new Date(s.punchInTime)).toISOString().split('T')[0];
      const key=s.employeeId+'_'+wk;byEmpWeek[key]=(byEmpWeek[key]||0)+s.totalWorkedHours;
    });
    Object.values(byEmpWeek).forEach(h=>{if(h>40)overtimeHours+=(h-40);});

    return{
      scheduledHours,actualHours,
      completionRate:activeShifts.length?Math.round((completed/activeShifts.length)*100):100,
      uncoveredShifts:uncovered,
      scheduleChanges:changedCount,
      cancellations:cancelledCount,
      overtimeImpactHours:overtimeHours,
      varianceHours:actualHours-scheduledHours,
    };
  }

  // ══════════════════════════════════════════════════════════════
  // PERFORMANCE METRICS SNAPSHOT (for trend comparisons / insight engine)
  // ══════════════════════════════════════════════════════════════
  function snapshotMetrics(companyId){
    const metrics=_get(AK.METRICS)||[];
    const kpi=attendanceKPIs(companyId,wkStart(new Date()).toISOString().split('T')[0],today());
    const snap={id:_uid('mx'),companyId,date:today(),attendanceRate:kpi.attendanceRate,lateArrivalRate:kpi.lateArrivalRate,totalHours:kpi.totalHours,capturedAt:new Date().toISOString()};
    // One snapshot per company per day
    const filtered=metrics.filter(m=>!(m.companyId===companyId&&m.date===today()));
    filtered.push(snap);
    _set(AK.METRICS,filtered);
    return snap;
  }
  function getMetricHistory(companyId,limit=30){
    return (_get(AK.METRICS)||[]).filter(m=>m.companyId===companyId).sort((a,b)=>a.date.localeCompare(b.date)).slice(-limit);
  }

  // ── ANALYTICS EVENT LOG (lightweight usage tracking for this module itself) ──
  function logEvent(companyId,eventType,detail){
    const events=_get(AK.EVENTS)||[];
    events.unshift({id:_uid('ev'),companyId,eventType,detail,at:new Date().toISOString()});
    _set(AK.EVENTS,events.slice(0,1000));
  }

  return{
    AK,allEmployees,allSessions,allShifts,allLeave,allLocations,dateRange,wkStart,today,fmtH,t2m,
    workforceOverview,attendanceKPIs,productivityKPIs,
    dailyView,weeklyView,monthlyView,
    employeeReliability,employeeProfile,
    locationComparison,scheduleAnalytics,
    snapshotMetrics,getMetricHistory,logEvent,
    syncToSupabase:anSbSync, // shared by reportsService.js / insightEngine.js so the
                              // Supabase client + table map is defined exactly once
  };
})();
