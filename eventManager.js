/* ══════════════════════════════════════════════════════════════════
   SmartTime — eventManager.js
   ══════════════════════════════════════════════════════════════════
   Event-driven layer sitting on top of notificationService.js.
   Existing modules call EventMgr.emit(eventType, payload) at the
   moment something happens (a punch, a shift save, a leave decision).
   This file owns the mapping from "what happened" to "who gets
   notified, with what message" — so host pages never construct
   notification text themselves; they just report facts.

   Integration into existing modules is a single added line at each
   call site (e.g. after a punch is recorded), never a rewrite of the
   surrounding function. See the "Wired call sites" note in the
   architecture docs for the exact list of one-line insertions.
   ══════════════════════════════════════════════════════════════════ */

const EventMgr=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}

  // ── Company-scoped lookups (read-only, shared keys) ───────────────
  function membersOf(companyId){return (_get('st3_members')||[]).filter(m=>m.companyId===companyId);}
  function managersOf(companyId,locationId){
    const members=membersOf(companyId);
    const managerRoles=['company_owner','hr_administrator','regional_manager','store_manager'];
    let mgrs=members.filter(m=>managerRoles.includes(m.orgRole));
    if(locationId)mgrs=mgrs.filter(m=>(m.locationIds||[]).includes(locationId));
    return mgrs;
  }
  function currentCompanyId(){
    return _get('st3_current_company')||'co_default';
  }

  // ── EVENT → NOTIFICATION templates ────────────────────────────────
  // Each handler receives the event payload and is responsible for
  // resolving recipients + composing the message, then calling
  // NotifSvc.create() once per recipient.
  const HANDLERS={

    // ── Attendance ──────────────────────────────────────────────────
    PUNCH_IN(p){
      managersOf(p.companyId,p.locationId).forEach(mgr=>{
        NotifSvc.create({companyId:p.companyId,recipientEmail:mgr.email,category:'attendance',
          title:`${p.employeeName} punched in`,body:`${p.employeeName} clocked in at ${p.time}${p.locationName?' · '+p.locationName:''}.`,
          priority:'low',meta:{employeeId:p.employeeId}});
      });
    },
    MISSING_PUNCH_OUT_REMINDER(p){
      NotifSvc.create({companyId:p.companyId,recipientEmail:p.employeeEmail,category:'attendance',
        title:'Reminder: complete your Punch Out',
        body:`You're still clocked in from ${p.punchInTime}. Don't forget to punch out.`,
        priority:'high',link:'#attendance'});
    },
    LATE_ARRIVAL(p){
      managersOf(p.companyId,p.locationId).forEach(mgr=>{
        NotifSvc.create({companyId:p.companyId,recipientEmail:mgr.email,category:'attendance',
          title:`${p.employeeName} arrived late`,
          body:`${p.employeeName} clocked in ${p.minutesLate} minutes after their scheduled start.`,
          priority:'normal',meta:{employeeId:p.employeeId}});
      });
    },
    SUSPICIOUS_GPS(p){
      managersOf(p.companyId,p.locationId).forEach(mgr=>{
        NotifSvc.create({companyId:p.companyId,recipientEmail:mgr.email,category:'security',
          title:'Suspicious punch location detected',
          body:`${p.employeeName}'s punch was recorded ${p.distanceMeters}m from the authorized zone.`,
          priority:'high',meta:{employeeId:p.employeeId}});
      });
    },

    // ── Scheduling ──────────────────────────────────────────────────
    SHIFT_ASSIGNED(p){
      NotifSvc.create({companyId:p.companyId,recipientEmail:p.employeeEmail,category:'schedule',
        title:'New shift assigned',body:`You've been scheduled for ${p.date}, ${p.startTime}–${p.endTime}${p.location?' at '+p.location:''}.`,
        priority:'normal',link:'#schedule'});
    },
    SCHEDULE_CHANGED(p){
      NotifSvc.create({companyId:p.companyId,recipientEmail:p.employeeEmail,category:'schedule',
        title:'Your shift was changed',body:`Your shift on ${p.date} was updated to ${p.startTime}–${p.endTime}. Please review your schedule.`,
        priority:'high',link:'#schedule'});
    },
    SHIFT_CANCELLED(p){
      NotifSvc.create({companyId:p.companyId,recipientEmail:p.employeeEmail,category:'schedule',
        title:'Shift cancelled',body:`Your shift on ${p.date} (${p.startTime}–${p.endTime}) has been cancelled.`,
        priority:'high',link:'#schedule'});
    },
    SHIFT_REMINDER(p){
      NotifSvc.create({companyId:p.companyId,recipientEmail:p.employeeEmail,category:'schedule',
        title:'Your shift starts soon',body:`Your shift starts in ${p.minutesUntil} minutes${p.location?' at '+p.location:''}.`,
        priority:'normal',link:'#schedule'});
    },

    // ── Time-off ────────────────────────────────────────────────────
    LEAVE_SUBMITTED(p){
      managersOf(p.companyId).forEach(mgr=>{
        NotifSvc.create({companyId:p.companyId,recipientEmail:mgr.email,category:'timeoff',
          title:'New time-off request',body:`${p.employeeName} requested ${p.type} leave from ${p.startDate} to ${p.endDate}.`,
          priority:'normal',link:'#leave'});
      });
    },
    LEAVE_APPROVED(p){
      NotifSvc.create({companyId:p.companyId,recipientEmail:p.employeeEmail,category:'timeoff',
        title:'Time-off request approved',body:`Your ${p.type} leave request (${p.startDate} → ${p.endDate}) was approved.${p.comment?' Note: '+p.comment:''}`,
        priority:'normal',link:'#leave'});
    },
    LEAVE_REJECTED(p){
      NotifSvc.create({companyId:p.companyId,recipientEmail:p.employeeEmail,category:'timeoff',
        title:'Time-off request declined',body:`Your ${p.type} leave request (${p.startDate} → ${p.endDate}) was declined.${p.comment?' Note: '+p.comment:''}`,
        priority:'high',link:'#leave'});
    },

    // ── System / security ───────────────────────────────────────────
    DAILY_LATE_SUMMARY(p){
      managersOf(p.companyId,p.locationId).forEach(mgr=>{
        NotifSvc.create({companyId:p.companyId,recipientEmail:mgr.email,category:'system',
          title:'Daily attendance summary',body:`${p.lateCount} employee(s) are late today.`,
          priority:p.lateCount>0?'normal':'low'});
      });
    },
    WEEKLY_REPORT_READY(p){
      managersOf(p.companyId).forEach(mgr=>{
        NotifSvc.create({companyId:p.companyId,recipientEmail:mgr.email,category:'system',
          title:'Weekly attendance report available',body:`This week's attendance report is ready to view.`,
          priority:'low',link:'#analytics'});
      });
    },
  };

  function emit(eventType,payload){
    const handler=HANDLERS[eventType];
    if(!handler){console.warn(`[EventMgr] Unknown event type: ${eventType}`);return;}
    payload.companyId=payload.companyId||currentCompanyId();
    try{handler(payload);}
    catch(e){console.warn(`[EventMgr] Handler for ${eventType} failed`,e);}
  }

  // ── AUTOMATION ENGINE ──────────────────────────────────────────────
  // Foundation for time-based automatic notifications. Each check is a
  // pure function over existing localStorage data (shifts, sessions,
  // punches) — safe to call repeatedly (idempotent per day via a
  // "already notified" marker) and safe to call from any host page.
  const AUTOMATION_MARK_KEY='st4_automation_marks';
  function _alreadyRan(markId){
    const marks=_get(AUTOMATION_MARK_KEY)||{};
    return marks[markId]===new Date().toISOString().split('T')[0];
  }
  function _markRan(markId){
    const marks=_get(AUTOMATION_MARK_KEY)||{};
    marks[markId]=new Date().toISOString().split('T')[0];
    localStorage.setItem(AUTOMATION_MARK_KEY,JSON.stringify(marks));
  }

  function checkShiftReminders(){
    const shifts=_get('st2_shifts')||[];
    const today=new Date().toISOString().split('T')[0];
    const nowMin=new Date().getHours()*60+new Date().getMinutes();
    const members=_get('st3_members')||[];
    shifts.filter(s=>s.date===today&&(s.status==='published'||s.status==='confirmed')).forEach(sh=>{
      const [h,m]=sh.startTime.split(':').map(Number);
      const startMin=h*60+m;
      const diff=startMin-nowMin;
      if(diff>=25&&diff<=35){
        const markId=`shift_reminder_${sh.id}`;
        if(_alreadyRan(markId))return;
        const member=members.find(mm=>mm.email&&sh.employeeId&&mm.id===sh.employeeId)||members.find(mm=>mm.name===sh.employeeName);
        const email=member?.email;
        if(email)emit('SHIFT_REMINDER',{companyId:currentCompanyId(),employeeEmail:email,minutesUntil:diff,location:sh.location});
        _markRan(markId);
      }
    });
  }

  function checkMissingPunchOuts(thresholdHours=10){
    const employees=_get('st2_emp')||[];
    const members=_get('st3_members')||[];
    employees.forEach(e=>{
      const p=_get('st2_punch_'+e.id);
      if(p&&p.status==='IN'){
        const hrsOpen=(Date.now()-new Date(p.punchInTime).getTime())/3600000;
        if(hrsOpen>=thresholdHours){
          const markId=`missing_out_${e.id}_${new Date().toISOString().split('T')[0]}`;
          if(_alreadyRan(markId))return;
          const member=members.find(m=>m.email===e.email);
          if(member)emit('MISSING_PUNCH_OUT_REMINDER',{companyId:member.companyId,employeeEmail:member.email,punchInTime:new Date(p.punchInTime).toLocaleTimeString()});
          _markRan(markId);
        }
      }
    });
  }

  function checkDailyLateSummary(){
    const markId='daily_late_summary';
    if(_alreadyRan(markId))return;
    const shifts=_get('st2_shifts')||[];
    const sessions=_get('st2_sess')||[];
    const today=new Date().toISOString().split('T')[0];
    const todShifts=shifts.filter(s=>s.date===today&&s.status!=='canceled'&&s.status!=='draft');
    let lateCount=0;
    todShifts.forEach(sh=>{
      const match=sessions.find(s=>s.employeeId===sh.employeeId&&s.punchInTime.startsWith(today));
      if(match){
        const [h,m]=sh.startTime.split(':').map(Number);
        const startMin=h*60+m;
        const actualMin=new Date(match.punchInTime).getHours()*60+new Date(match.punchInTime).getMinutes();
        if(actualMin>startMin+10)lateCount++;
      }
    });
    emit('DAILY_LATE_SUMMARY',{companyId:currentCompanyId(),lateCount});
    _markRan(markId);
  }

  function checkWeeklyReport(){
    const now=new Date();
    if(now.getDay()!==1)return; // Monday
    const markId='weekly_report_'+getWeekNumber(now);
    if(_alreadyRan(markId))return;
    emit('WEEKLY_REPORT_READY',{companyId:currentCompanyId()});
    _markRan(markId);
  }
  function getWeekNumber(d){
    const onejan=new Date(d.getFullYear(),0,1);
    return Math.ceil((((d-onejan)/86400000)+onejan.getDay()+1)/7);
  }

  function runAutomationSweep(){
    checkShiftReminders();
    checkMissingPunchOuts();
    checkDailyLateSummary();
    checkWeeklyReport();
  }

  // Run a sweep on load, then every 5 minutes, from whichever host page
  // is currently open. This is a pragmatic client-side scheduler; a
  // production deployment would move these checks server-side (e.g.
  // Supabase Edge Functions on a cron schedule) — see architecture docs.
  function startAutomationScheduler(intervalMs=300000){
    runAutomationSweep();
    setInterval(runAutomationSweep,intervalMs);
  }

  return{emit,runAutomationSweep,startAutomationScheduler,checkShiftReminders,checkMissingPunchOuts,checkDailyLateSummary,checkWeeklyReport};
})();
