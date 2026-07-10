/* ══════════════════════════════════════════════════════════════════
   SmartTime — analyticsDashboard.js
   ══════════════════════════════════════════════════════════════════
   UI rendering layer. Calls AnalyticsSvc for numbers, ReportsSvc for
   exports, InsightEngine for insights — never computes anything
   itself. Mounted once via:

     AnalyticsDashboard.mount({containerEl, companyId})

   Uses its own addEventListener wiring (event delegation via
   data-action), matching the notification system's pattern, so it
   drops into app.html without touching any existing onclick handler.
   ══════════════════════════════════════════════════════════════════ */

const AnalyticsDashboard=(function(){

  let ctx={companyId:null};
  let root;
  let currentRange={start:null,end:null};
  let attTab='daily';

  function esc(s){const d=document.createElement('div');d.textContent=s||'';return d.innerHTML;}
  function todayStr(){return new Date().toISOString().split('T')[0];}
  function daysAgo(n){const d=new Date();d.setDate(d.getDate()-n);return d.toISOString().split('T')[0];}

  function mount({containerEl,companyId}){
    ctx.companyId=companyId;
    root=containerEl;
    root.classList.add('ax-scope');
    currentRange={start:daysAgo(6),end:todayStr()};
    root.innerHTML=buildMarkup();
    wireEvents();
    ensureEmpModal();
    AnalyticsSvc.snapshotMetrics(companyId); // capture today's snapshot for trend insights
    renderAll();
  }

  function buildMarkup(){
    return`
      <div class="ax-hdr">
        <div><div class="ax-title">Workforce Intelligence</div><div class="ax-sub">Analytics, performance insights, and reports</div></div>
        <div class="ax-filters">
          <input type="date" class="ax-fi" id="ax-range-start" value="${currentRange.start}"/>
          <span style="color:var(--ax-s400);font-size:12px">to</span>
          <input type="date" class="ax-fi" id="ax-range-end" value="${currentRange.end}"/>
          <button class="ax-btn ax-btn-ghost" data-action="ax-apply-range">Apply</button>
        </div>
      </div>

      <div class="ax-section">
        <div class="ax-hdr"><div class="ax-title" style="font-size:14px">Executive Dashboard</div></div>
        <div class="ax-g3" style="margin-bottom:12px" id="ax-workforce-kpis"></div>
        <div class="ax-g3" style="margin-bottom:12px" id="ax-attendance-kpis"></div>
        <div class="ax-g3" id="ax-productivity-kpis"></div>
      </div>

      <div class="ax-section">
        <div class="ax-card">
          <div class="ax-hdr"><div class="ax-title" style="font-size:14px">🧠 Workforce Insights</div><span class="ax-sub">Rule-based foundation — ready for AI</span></div>
          <div id="ax-insights-list"></div>
        </div>
      </div>

      <div class="ax-section">
        <div class="ax-title" style="font-size:14px;margin-bottom:12px">Attendance Analytics</div>
        <div class="ax-tabs">
          <div class="ax-tab ax-on" data-action="ax-att-tab" data-tab="daily">Daily</div>
          <div class="ax-tab" data-action="ax-att-tab" data-tab="weekly">Weekly</div>
          <div class="ax-tab" data-action="ax-att-tab" data-tab="monthly">Monthly</div>
        </div>
        <div id="ax-att-panel"></div>
      </div>

      <div class="ax-section">
        <div class="ax-hdr"><div class="ax-title" style="font-size:14px">Employee Performance</div></div>
        <div id="ax-emp-list" style="display:flex;flex-direction:column;gap:8px"></div>
      </div>

      <div class="ax-section">
        <div class="ax-hdr">
          <div><div class="ax-title" style="font-size:14px">Location Analytics</div></div>
          <select class="ax-fs" id="ax-loc-dept-filter"><option value="all">All Departments</option></select>
        </div>
        <div class="ax-tw"><table><thead><tr><th>Location</th><th>Employees</th><th>Attendance Rate</th><th>Labor Hours</th><th>Late Arrivals</th><th>Staffed Now</th></tr></thead><tbody id="ax-loc-tbody"></tbody></table></div>
      </div>

      <div class="ax-section">
        <div class="ax-hdr"><div class="ax-title" style="font-size:14px">Schedule Analytics</div></div>
        <div class="ax-g4" id="ax-sched-kpis"></div>
      </div>

      <div class="ax-section">
        <div class="ax-card">
          <div class="ax-hdr"><div class="ax-title" style="font-size:14px">📄 Reports</div></div>
          <div class="ax-filters">
            <select class="ax-fs" id="ax-report-type">
              <option value="attendance">Attendance Report</option>
              <option value="hours">Employee Hours Report</option>
              <option value="schedule">Schedule Report</option>
              <option value="timeoff">Time-Off Report</option>
            </select>
            <button class="ax-btn ax-btn-primary" data-action="ax-generate-report">Generate</button>
          </div>
          <div id="ax-report-output"></div>
        </div>
      </div>
    `;
  }

  function wireEvents(){
    root.addEventListener('click',(e)=>{
      const el=e.target.closest('[data-action]');
      if(!el)return;
      const action=el.dataset.action;
      if(action==='ax-apply-range'){
        currentRange.start=document.getElementById('ax-range-start').value;
        currentRange.end=document.getElementById('ax-range-end').value;
        renderAll();
      }
      if(action==='ax-att-tab'){
        attTab=el.dataset.tab;
        root.querySelectorAll('.ax-tab').forEach(t=>t.classList.toggle('ax-on',t===el));
        renderAttendancePanel();
      }
      if(action==='ax-generate-report')generateReport();
      if(action==='ax-export'){
        const format=el.dataset.format;
        if(window.__axCurrentReport){
          if(format==='csv')ReportsSvc.exportCSV(window.__axCurrentReport);
          if(format==='excel')ReportsSvc.exportExcel(window.__axCurrentReport);
          if(format==='pdf')ReportsSvc.exportPDF(window.__axCurrentReport);
        }
        document.getElementById('ax-export-menu')?.classList.remove('ax-open');
      }
      if(action==='ax-toggle-export')document.getElementById('ax-export-menu')?.classList.toggle('ax-open');
      if(action==='ax-open-emp-profile')openEmployeeProfile(el.dataset.id);
    });
    const deptFilter=document.getElementById('ax-loc-dept-filter');
    if(deptFilter)deptFilter.addEventListener('change',renderLocationAnalytics);
    document.addEventListener('click',(e)=>{
      const menu=document.getElementById('ax-export-menu');
      if(menu&&menu.classList.contains('ax-open')&&!e.target.closest('.ax-export-wrap'))menu.classList.remove('ax-open');
    });
  }

  function renderAll(){
    renderExecutiveDashboard();
    renderInsights();
    renderAttendancePanel();
    renderEmployeePerformance();
    renderLocationAnalytics();
    renderScheduleAnalytics();
  }

  // ── EXECUTIVE DASHBOARD ─────────────────────────────────────────
  function renderExecutiveDashboard(){
    const wf=AnalyticsSvc.workforceOverview(ctx.companyId);
    document.getElementById('ax-workforce-kpis').innerHTML=[
      kpi('blue',wf.totalEmployees,'Total Employees'),
      kpi('green',wf.workingNow,'Working Now'),
      kpi('amber',wf.absentToday,'Absent Today'),
    ].join('');

    const att=AnalyticsSvc.attendanceKPIs(ctx.companyId,currentRange.start,currentRange.end);
    document.getElementById('ax-attendance-kpis').innerHTML=[
      kpi('blue',att.attendanceRate+'%','Attendance Rate'),
      kpi('red',att.lateArrivalRate+'%','Late Arrival Rate'),
      kpi('amber',att.missingPunches,'Missing Punches'),
    ].join('');

    const prod=AnalyticsSvc.productivityKPIs(ctx.companyId,currentRange.start,currentRange.end);
    document.getElementById('ax-productivity-kpis').innerHTML=[
      kpi('blue',AnalyticsSvc.fmtH(prod.totalHours),'Total Hours Worked'),
      kpi('purple',AnalyticsSvc.fmtH(prod.avgHoursPerEmployee),'Avg Hours / Employee'),
      kpi('amber',AnalyticsSvc.fmtH(prod.overtimeHours),'Overtime Hours'),
    ].join('');
  }
  function kpi(color,val,label){
    return`<div class="ax-kpi ax-kpi-${color}"><div class="ax-kv ax-kv-${color==='red'?'red':color==='green'?'green':color==='amber'?'amber':''}">${val}</div><div class="ax-kl">${label}</div></div>`;
  }

  // ── INSIGHTS ────────────────────────────────────────────────────
  function renderInsights(){
    const insights=InsightEngine.runAll({companyId:ctx.companyId,startDate:currentRange.start,endDate:currentRange.end});
    const el=document.getElementById('ax-insights-list');
    if(!insights.length){el.innerHTML=`<div class="ax-empty"><div class="ax-empty-icon">✨</div>No notable patterns detected in this period — workforce metrics look steady.</div>`;return;}
    const icon={critical:'🔴',warning:'🟡',positive:'🟢'};
    el.innerHTML=insights.map(i=>`
      <div class="ax-insight ax-insight-${i.severity}">
        <div class="ax-insight-icon">${icon[i.severity]||'💡'}</div>
        <div style="flex:1"><div class="ax-insight-title">${esc(i.title)}</div><div class="ax-insight-detail">${esc(i.detail)}</div></div>
        <span class="ax-insight-badge ax-p${i.severity==='critical'?'r':i.severity==='warning'?'w':'g'}">${i.category}</span>
      </div>`).join('');
  }

  // ── ATTENDANCE ANALYTICS ───────────────────────────────────────
  function renderAttendancePanel(){
    const panel=document.getElementById('ax-att-panel');
    if(attTab==='daily'){
      const d=AnalyticsSvc.dailyView(ctx.companyId,currentRange.end);
      panel.innerHTML=`<div class="ax-g4">
        ${attGroup('🟢 Worked',d.worked.map(w=>`${w.emp.name} — ${w.shift.startTime}`))}
        ${attGroup('🟡 Late',d.late.map(w=>`${w.emp.name} — ${w.minutesLate}m late`))}
        ${attGroup('🔴 Absent',d.absent.map(w=>`${w.emp.name} — ${w.shift.startTime}–${w.shift.endTime}`))}
        ${attGroup('⚠️ Forgot Punch',d.forgotPunch.map(w=>`${w.emp.name} — still clocked in`))}
      </div>`;
    }else if(attTab==='weekly'){
      const wv=AnalyticsSvc.weeklyView(ctx.companyId,AnalyticsSvc.wkStart(new Date(currentRange.end)).toISOString().split('T')[0]);
      const maxH=Math.max(...wv.perDay.map(d=>d.totalHours),1);
      panel.innerHTML=`<div class="ax-card">
        <div class="ax-sub" style="margin-bottom:10px">Hours worked per day this week</div>
        <div class="ax-bar-chart">${wv.perDay.map(d=>{
          const pct=Math.max(3,Math.round(d.totalHours/maxH*100));
          const lbl=new Date(d.date+'T12:00:00').toLocaleDateString([],{weekday:'short'});
          return`<div class="ax-bar-col"><div class="ax-bar" style="height:${pct}%" title="${AnalyticsSvc.fmtH(d.totalHours)}"></div><div class="ax-bar-lbl">${lbl}</div></div>`;
        }).join('')}</div>
      </div>
      <div class="ax-card" style="margin-top:12px"><div class="ax-sub" style="margin-bottom:10px">Location comparison this week</div>
        ${wv.byLocation.length?wv.byLocation.map(l=>hbar(l.location.name,l.hours,Math.max(...wv.byLocation.map(x=>x.hours),1))).join(''):'<div class="ax-empty">No locations configured.</div>'}
      </div>`;
    }else{
      const now=new Date(currentRange.end+'T12:00:00');
      const mv=AnalyticsSvc.monthlyView(ctx.companyId,now.getFullYear(),now.getMonth()+1);
      panel.innerHTML=`<div class="ax-card">
        <div class="ax-sub" style="margin-bottom:10px">Reliability score by employee this month</div>
        ${mv.scores.length?mv.scores.map(s=>hbar(s.emp.name,s.attendanceScore,100,'%')).join(''):'<div class="ax-empty">No data yet.</div>'}
      </div>
      <div class="ax-card" style="margin-top:12px"><div class="ax-sub" style="margin-bottom:10px">Absence patterns this month</div>
        ${mv.absencePatterns.length?mv.absencePatterns.map(a=>`<div class="ax-hbar-row"><span class="ax-hbar-label">${esc(a.emp.name)}</span><span class="ax-pill ${a.count>=3?'ax-pr':'ax-pw'}">${a.count} no-show${a.count>1?'s':''}</span></div>`).join(''):'<div class="ax-empty" style="padding:12px 0">No absence patterns detected ✅</div>'}
      </div>`;
    }
  }
  function attGroup(label,items){
    return`<div class="ax-card"><div class="ax-sub" style="margin-bottom:8px;font-weight:700;color:var(--ax-ink)">${label} (${items.length})</div>${items.length?items.slice(0,6).map(i=>`<div style="font-size:12px;padding:4px 0;color:var(--ax-s500)">${esc(i)}</div>`).join(''):'<div style="font-size:12px;color:var(--ax-s400)">None</div>'}</div>`;
  }
  function hbar(label,val,max,suffix=''){
    const pct=max>0?Math.round(val/max*100):0;
    return`<div class="ax-hbar-row"><span class="ax-hbar-label">${esc(label)}</span><div class="ax-hbar-track"><div class="ax-hbar-fill" style="width:${pct}%"></div></div><span class="ax-hbar-val">${typeof val==='number'&&suffix===''?AnalyticsSvc.fmtH(val):val+suffix}</span></div>`;
  }

  // ── EMPLOYEE PERFORMANCE ───────────────────────────────────────
  function renderEmployeePerformance(){
    const emps=AnalyticsSvc.allEmployees(ctx.companyId).filter(e=>e.status==='active');
    const el=document.getElementById('ax-emp-list');
    if(!emps.length){el.innerHTML=`<div class="ax-empty">No active employees.</div>`;return;}
    el.innerHTML=emps.map(e=>{
      const p=AnalyticsSvc.employeeProfile(e.id,currentRange.start,currentRange.end);
      const scoreColor=p.attendancePercentage>=90?'var(--ax-green)':p.attendancePercentage>=70?'var(--ax-amber)':'var(--ax-red)';
      return`<div class="ax-emp-row" data-action="ax-open-emp-profile" data-id="${e.id}">
        <div class="ax-emp-av">${e.name.split(' ').map(n=>n[0]).join('').slice(0,2)}</div>
        <div><div class="ax-emp-name">${esc(e.name)}</div><div class="ax-emp-sub">${AnalyticsSvc.fmtH(p.totalHours)}h · ${p.lateArrivals} late · ${p.absences} absent</div></div>
        <div class="ax-emp-score" style="color:${scoreColor}">${p.attendancePercentage}%</div>
      </div>`;
    }).join('');
  }

  let empModalEl;
  function ensureEmpModal(){
    if(document.getElementById('ax-emp-modal')){empModalEl=document.getElementById('ax-emp-modal');return;}
    empModalEl=document.createElement('div');
    empModalEl.id='ax-emp-modal';
    empModalEl.className='ax-modal-ov ax-scope';
    empModalEl.innerHTML=`<div class="ax-modal"><div class="ax-modal-hdr"><div class="ax-modal-title" id="ax-emp-modal-title">Employee</div><button class="ax-icon-btn" id="ax-emp-modal-close">✕</button></div><div class="ax-modal-body" id="ax-emp-modal-body"></div><div class="ax-modal-ft"><button class="ax-btn ax-btn-ghost" id="ax-emp-modal-close2">Close</button></div></div>`;
    document.body.appendChild(empModalEl);
    empModalEl.querySelectorAll('#ax-emp-modal-close,#ax-emp-modal-close2').forEach(b=>b.addEventListener('click',()=>empModalEl.classList.remove('ax-open')));
    empModalEl.addEventListener('click',(e)=>{if(e.target===empModalEl)empModalEl.classList.remove('ax-open');});
  }
  function openEmployeeProfile(empId){
    const p=AnalyticsSvc.employeeProfile(empId,currentRange.start,currentRange.end);
    if(!p)return;
    document.getElementById('ax-emp-modal-title').textContent=p.employee.name;
    document.getElementById('ax-emp-modal-body').innerHTML=`
      <div class="ax-g3" style="margin-bottom:14px">
        ${kpi('blue',AnalyticsSvc.fmtH(p.totalHours),'Total Hours')}
        ${kpi('green',p.attendancePercentage+'%','Attendance')}
        ${kpi('purple',p.punctualityScore+'%','Punctuality')}
      </div>
      <div class="ax-hbar-row"><span class="ax-hbar-label">Late Arrivals</span><span class="ax-pill ax-pw">${p.lateArrivals}</span></div>
      <div class="ax-hbar-row"><span class="ax-hbar-label">Absences</span><span class="ax-pill ax-pr">${p.absences}</span></div>
      <div class="ax-hbar-row"><span class="ax-hbar-label">Overtime</span><span class="ax-pill ax-pb">${AnalyticsSvc.fmtH(p.overtimeHours)}h</span></div>
      <div class="ax-hbar-row"><span class="ax-hbar-label">Schedule Compliance</span><span class="ax-pill ax-pg">${p.scheduleCompliance}%</span></div>
      <div class="ax-hbar-row"><span class="ax-hbar-label">Sessions Logged</span><span class="ax-pill ax-pgr">${p.sessionCount}</span></div>
    `;
    empModalEl.classList.add('ax-open');
  }

  // ── LOCATION ANALYTICS ─────────────────────────────────────────
  function renderLocationAnalytics(){
    const depts=[...new Set(AnalyticsSvc.allEmployees(ctx.companyId).map(e=>e.department).filter(Boolean))];
    const sel=document.getElementById('ax-loc-dept-filter');
    if(sel&&sel.options.length<=1)depts.forEach(d=>{const o=document.createElement('option');o.value=d;o.textContent=d;sel.appendChild(o);});
    const dept=sel?.value||'all';
    const rows=AnalyticsSvc.locationComparison(ctx.companyId,currentRange.start,currentRange.end,dept);
    const tb=document.getElementById('ax-loc-tbody');
    if(!rows.length){tb.innerHTML=`<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--ax-s400)">No locations configured yet.</td></tr>`;return;}
    tb.innerHTML=rows.map(r=>`<tr>
      <td style="font-weight:600">${esc(r.location.name)}</td>
      <td>${r.employeeCount}</td>
      <td><span class="ax-pill ${r.attendanceRate>=90?'ax-pg':r.attendanceRate>=70?'ax-pw':'ax-pr'}">${r.attendanceRate}%</span></td>
      <td>${AnalyticsSvc.fmtH(r.laborHours)}</td>
      <td>${r.lateArrivals}</td>
      <td><span class="ax-pill ${r.staffingLevel>0?'ax-pb':'ax-pgr'}">${r.staffingLevel} active</span></td>
    </tr>`).join('');
  }

  // ── SCHEDULE ANALYTICS ─────────────────────────────────────────
  function renderScheduleAnalytics(){
    const s=AnalyticsSvc.scheduleAnalytics(ctx.companyId,currentRange.start,currentRange.end);
    document.getElementById('ax-sched-kpis').innerHTML=[
      kpi('blue',AnalyticsSvc.fmtH(s.scheduledHours),'Scheduled Hours'),
      kpi('green',AnalyticsSvc.fmtH(s.actualHours),'Actual Hours'),
      kpi('purple',s.completionRate+'%','Shift Completion Rate'),
      kpi('red',s.uncoveredShifts,'Uncovered Shifts'),
      kpi('amber',s.scheduleChanges,'Schedule Changes'),
      kpi('amber',AnalyticsSvc.fmtH(s.overtimeImpactHours),'Overtime Impact'),
    ].join('');
  }

  // ── REPORTS ──────────────────────────────────────────────────────
  function generateReport(){
    const type=document.getElementById('ax-report-type').value;
    const report=ReportsSvc.build(type,ctx.companyId,currentRange.start,currentRange.end);
    window.__axCurrentReport=report;
    const out=document.getElementById('ax-report-output');
    out.innerHTML=`
      <div class="ax-hdr" style="margin-top:14px">
        <div class="ax-sub">${report.rows.length} row(s) · ${esc(report.title)}</div>
        <div class="ax-export-wrap">
          <button class="ax-btn ax-btn-primary" data-action="ax-toggle-export">Export ▾</button>
          <div class="ax-export-menu" id="ax-export-menu">
            <div class="ax-export-item" data-action="ax-export" data-format="csv">📄 CSV</div>
            <div class="ax-export-item" data-action="ax-export" data-format="excel">📊 Excel</div>
            <div class="ax-export-item" data-action="ax-export" data-format="pdf">🖨️ PDF (print)</div>
          </div>
        </div>
      </div>
      <div class="ax-tw" style="margin-top:10px;max-height:320px;overflow-y:auto">
        <table><thead><tr>${report.columns.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${report.rows.length?report.rows.map(r=>`<tr>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="${report.columns.length}" style="text-align:center;padding:20px;color:var(--ax-s400)">No data in this range.</td></tr>`}</tbody></table>
      </div>`;
  }

  return{mount};
})();
