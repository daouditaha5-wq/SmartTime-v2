/* ══════════════════════════════════════════════════════════════════
   SmartTime — policyUI.js
   ══════════════════════════════════════════════════════════════════
   The Workforce Policy Center admin UI. Data-driven from POLICY_SCHEMA
   (one renderer for all 16 categories, not 16 hand-coded panels — the
   same pattern organization.html's Settings page already established).
   Mounted via:

     PolicyUI.mount({containerEl, companyId, authorEmail})

   Own event delegation (data-action dispatcher), own CSS scope
   (--px-*) — drops into app.html without touching any existing code
   beyond the one mount call.
   ══════════════════════════════════════════════════════════════════ */

const PolicyUI=(function(){

  let ctx={companyId:null,authorEmail:null};
  let root;
  let editScope={level:'company',id:null}; // what we're currently editing
  let searchTerm='';

  function esc(s){const d=document.createElement('div');d.textContent=s??'';return d.innerHTML;}

  // ══════════════════════════════════════════════════════════════
  // SCHEMA — maps every brief-required category to its field list.
  // field.type: 'toggle' | 'number' | 'text' | 'select'
  // field.path is the dotted path into the policy object.
  // ══════════════════════════════════════════════════════════════
  const POLICY_SCHEMA=[
    {cat:'generalAttendance',icon:'📋',label:'General Attendance',help:'Baseline rules for how attendance is tracked.',fields:[
      {path:'generalAttendance.requirePunchForShift',label:'Require a punch for every scheduled shift',type:'toggle'},
      {path:'generalAttendance.allowUnscheduledPunch',label:'Allow punches with no scheduled shift',type:'toggle'},
      {path:'generalAttendance.timezone',label:'Default Timezone',type:'select',options:[['America/Toronto','America/Toronto'],['America/Vancouver','America/Vancouver'],['America/New_York','America/New York'],['Europe/Paris','Europe/Paris'],['Europe/London','Europe/London']]},
    ]},
    {cat:'workingHours',icon:'⏰',label:'Working Hours',help:'Expected, minimum, and maximum hours; schedule type; grace periods.',fields:[
      {path:'workingHours.dailyExpectedHours',label:'Daily Expected Hours',type:'number'},
      {path:'workingHours.weeklyExpectedHours',label:'Weekly Expected Hours',type:'number'},
      {path:'workingHours.maxDailyHours',label:'Maximum Daily Hours',type:'number'},
      {path:'workingHours.maxWeeklyHours',label:'Maximum Weekly Hours',type:'number'},
      {path:'workingHours.minHours',label:'Minimum Hours',type:'number'},
      {path:'workingHours.shiftDurationMinutes',label:'Standard Shift Duration (min)',type:'number'},
      {path:'workingHours.scheduleType',label:'Schedule Type',type:'select',options:[['fixed','Fixed'],['flexible','Flexible'],['split','Split Shifts'],['rotating','Rotating']]},
      {path:'workingHours.gracePeriodBeforeMin',label:'Grace Period Before Shift (min)',type:'number'},
      {path:'workingHours.gracePeriodAfterMin',label:'Grace Period After Shift Start (min)',type:'number'},
    ]},
    {cat:'breaks',icon:'☕',label:'Break Policies',help:'Paid/unpaid breaks, auto-deduction, min/max duration.',fields:[
      {path:'breaks.paidBreaksAllowed',label:'Paid Breaks Allowed',type:'toggle'},
      {path:'breaks.unpaidBreaksAllowed',label:'Unpaid Breaks Allowed',type:'toggle'},
      {path:'breaks.mealBreakMinutes',label:'Meal Break Length (min)',type:'number'},
      {path:'breaks.coffeeBreakMinutes',label:'Coffee Break Length (min)',type:'number'},
      {path:'breaks.mandatoryBreaks',label:'Mandatory Breaks',type:'toggle'},
      {path:'breaks.autoDeduct',label:'Automatic Break Deduction',type:'toggle'},
      {path:'breaks.manualApproval',label:'Manual Break Approval',type:'toggle'},
      {path:'breaks.minBreakMinutes',label:'Minimum Break Duration (min)',type:'number'},
      {path:'breaks.maxBreakMinutes',label:'Maximum Break Duration (min)',type:'number'},
      {path:'breaks.reminderEnabled',label:'Break Reminder Notifications',type:'toggle'},
      {path:'breaks.reminderAfterHours',label:'Remind After (hours worked)',type:'number'},
    ]},
    {cat:'overtime',icon:'⏱️',label:'Overtime Rules',help:'Thresholds, multipliers, approval requirements.',fields:[
      {path:'overtime.dailyThresholdHours',label:'Overtime After (hours/day)',type:'number'},
      {path:'overtime.weeklyThresholdHours',label:'Overtime After (hours/week)',type:'number'},
      {path:'overtime.doubleOvertimeThresholdHours',label:'Double Overtime After (hours/day)',type:'number'},
      {path:'overtime.weekendOvertimeMultiplier',label:'Weekend Overtime Multiplier',type:'number'},
      {path:'overtime.holidayOvertimeMultiplier',label:'Holiday Overtime Multiplier',type:'number'},
      {path:'overtime.nightOvertimeMultiplier',label:'Night Overtime Multiplier',type:'number'},
      {path:'overtime.requireManagerApproval',label:'Require Manager Approval',type:'toggle'},
      {path:'overtime.autoApprove',label:'Automatic Overtime Approval',type:'toggle'},
      {path:'overtime.maxOvertimeHoursPerWeek',label:'Maximum Overtime (hours/week)',type:'number'},
    ]},
    {cat:'nightShift',icon:'🌙',label:'Night Shift Rules',help:'Define the night-shift window and its pay premium.',fields:[
      {path:'nightShift.enabled',label:'Night Shift Rules Enabled',type:'toggle'},
      {path:'nightShift.startTime',label:'Night Shift Starts',type:'text'},
      {path:'nightShift.endTime',label:'Night Shift Ends',type:'text'},
      {path:'nightShift.payMultiplier',label:'Night Shift Pay Multiplier',type:'number'},
    ]},
    {cat:'weekend',icon:'📅',label:'Weekend Rules',help:'Which days count as weekend, and their pay premium.',fields:[
      {path:'weekend.weekendPayMultiplier',label:'Weekend Pay Multiplier',type:'number'},
    ]},
    {cat:'clockIn',icon:'⬆️',label:'Clock-In Rules',help:'Early/late punch handling.',fields:[
      {path:'clockIn.earlyPunchAllowedMin',label:'Early Punch Allowed (min before shift)',type:'number'},
      {path:'clockIn.latePunchToleranceMin',label:'Late Punch Tolerance (min)',type:'number'},
      {path:'clockIn.missedPunchAction',label:'Missed Punch Action',type:'select',options:[['flag','Flag for Review'],['block','Block Shift Start'],['autocreate','Auto-Create Record']]},
    ]},
    {cat:'clockOut',icon:'⬇️',label:'Clock-Out Rules',help:'Missing punch-out handling and auto punch-out.',fields:[
      {path:'clockOut.missingPunchOutHours',label:'Flag as Missing After (hours)',type:'number'},
      {path:'clockOut.autoPunchOutEnabled',label:'Automatic Punch-Out',type:'toggle'},
      {path:'clockOut.autoPunchOutAfterHours',label:'Auto Punch-Out After (hours)',type:'number'},
      {path:'clockOut.forgottenPunchReminderEnabled',label:'Forgotten Punch Reminders',type:'toggle'},
    ]},
    {cat:'clockRules',icon:'🔁',label:'Punch Corrections & Duplicates',help:'Duplicate prevention and manual correction rules.',fields:[
      {path:'clockRules.duplicatePreventionSeconds',label:'Duplicate Punch Cooldown (sec)',type:'number'},
      {path:'clockRules.allowManualCorrections',label:'Allow Manual Corrections',type:'toggle'},
      {path:'clockRules.punchToleranceMin',label:'General Punch Tolerance (min)',type:'number'},
    ]},
    {cat:'gps',icon:'📍',label:'GPS Validation',help:'Accuracy thresholds, remote work, field employee mode.',fields:[
      {path:'gps.gpsRequired',label:'GPS Required for Punches',type:'toggle'},
      {path:'gps.geofenceRadiusMeters',label:'Default Geofence Radius (m)',type:'number'},
      {path:'gps.gpsAccuracyThresholdMeters',label:'Required GPS Accuracy (m)',type:'number'},
      {path:'gps.remoteWorkAllowed',label:'Remote Work Allowed (skip geofence)',type:'toggle'},
      {path:'gps.fieldEmployeeMode',label:'Field Employee Mode',type:'toggle'},
      {path:'gps.gpsDisabled',label:'GPS Validation Disabled',type:'toggle'},
    ]},
    {cat:'geofencing',icon:'🗺️',label:'Geofencing',help:'',fields:[],custom:'geofencing'},
    {cat:'nfc',icon:'📲',label:'NFC Rules',help:'Tag lifecycle, timeouts, offline behavior.',fields:[
      {path:'nfc.multipleTagsPerLocation',label:'Allow Multiple Tags per Location',type:'toggle'},
      {path:'nfc.tagExpirationDays',label:'Tag Expiration (days, 0 = never)',type:'number'},
      {path:'nfc.validationTimeoutSeconds',label:'Validation Timeout (sec)',type:'number'},
      {path:'nfc.offlineBehavior',label:'Offline Behavior',type:'select',options:[['queue','Queue for Sync'],['reject','Reject Punch'],['allow_unverified','Allow Unverified']]},
      {path:'nfc.lostTagWorkflow',label:'Lost Tag Workflow',type:'select',options:[['deactivate_reissue','Deactivate & Reissue'],['manual_review','Manual Review']]},
    ]},
    {cat:'approvals',icon:'✅',label:'Approval Rules',help:'What requires manager sign-off.',fields:[
      {path:'approvals.leaveRequiresApproval',label:'Time-Off Requires Approval',type:'toggle'},
      {path:'approvals.overtimeRequiresApproval',label:'Overtime Requires Approval',type:'toggle'},
      {path:'approvals.punchEditRequiresApproval',label:'Punch Corrections Require Approval',type:'toggle'},
      {path:'approvals.scheduleChangeRequiresApproval',label:'Schedule Changes Require Approval',type:'toggle'},
    ]},
    {cat:'timeOff',icon:'🌴',label:'Time-Off Policies',help:'',fields:[],custom:'timeoff'},
    {cat:'holidays',icon:'🎉',label:'Holiday Rules & Calendar',help:'',fields:[
      {path:'holidays.holidayPayEligible',label:'Holidays are Paid',type:'toggle'},
      {path:'holidays.holidayPayMultiplier',label:'Holiday Pay Multiplier',type:'number'},
      {path:'holidays.holidayOvertimeStacks',label:'Holiday Pay Stacks with Overtime',type:'toggle'},
    ],custom:'holidays'},
    {cat:'compliance',icon:'⚖️',label:'Compliance',help:'',fields:[],custom:'compliance'},
    {cat:'payroll',icon:'💰',label:'Payroll Rules (Foundation)',help:'No payroll module exists yet — these settings are stored and validated for when it does.',fields:[
      {path:'payroll.payPeriod',label:'Pay Period',type:'select',options:[['weekly','Weekly'],['biweekly','Bi-weekly'],['semimonthly','Semi-monthly'],['monthly','Monthly']]},
      {path:'payroll.roundingRuleMinutes',label:'Time Rounding (minutes, 0 = off)',type:'number'},
    ]},
  ];

  function mount({containerEl,companyId,authorEmail}){
    ctx={companyId,authorEmail};
    root=containerEl;
    root.classList.add('px-scope');
    editScope={level:'company',id:companyId};
    root.innerHTML=buildMarkup();
    wireEvents();
    ensureAuditModal();
    renderCategories();
  }

  function buildMarkup(){
    return`
      <div class="px-toolbar">
        <input type="text" class="px-search" id="px-search" placeholder="Search policies… (e.g. 'overtime', 'grace period')"/>
        <select class="px-scope-select" id="px-scope-select"></select>
        <button class="px-btn px-btn-ghost" data-action="px-view-audit">📜 Audit Log</button>
      </div>
      <div id="px-categories"></div>
    `;
  }

  function wireEvents(){
    document.getElementById('px-search').addEventListener('input',(e)=>{searchTerm=e.target.value.toLowerCase();applySearchFilter();});
    const scopeSel=document.getElementById('px-scope-select');
    scopeSel.innerHTML=buildScopeOptions();
    scopeSel.addEventListener('change',()=>{
      const[level,id]=scopeSel.value.split('::');
      editScope={level,id};
      renderCategories();
    });
    root.addEventListener('click',(e)=>{
      const el=e.target.closest('[data-action]');
      if(!el)return;
      const action=el.dataset.action;
      if(action==='px-toggle-cat'){
        el.closest('.px-cat').classList.toggle('px-open');
      }
      if(action==='px-save-cat')saveCategory(el.dataset.cat);
      if(action==='px-view-audit')openAuditModal();
      if(action==='px-view-history')openHistoryModal(el.dataset.cat);
      if(action==='px-rollback'){
        rollbackVersion(el.dataset.cat,el.dataset.versionId);
      }
      if(action==='px-seed-holidays')seedHolidays();
      if(action==='px-add-holiday')addHolidayFromForm();
      if(action==='px-remove-holiday')removeHoliday(el.dataset.id);
      if(action==='px-save-geofence')saveGeofenceFromForm();
    });
  }

  function buildScopeOptions(){
    let opts=`<option value="company::${ctx.companyId}">🏢 Company-wide Policy</option>`;
    const locations=(JSON.parse(localStorage.getItem('st3_locations')||'[]')).filter(l=>l.companyId===ctx.companyId);
    locations.forEach(l=>{opts+=`<option value="location::${l.id}">📍 ${esc(l.name)} (Location Override)</option>`;});
    return opts;
  }

  // ── CATEGORY RENDERING ────────────────────────────────────────
  function renderCategories(){
    const el=document.getElementById('px-categories');
    el.innerHTML=POLICY_SCHEMA.map(schema=>renderCategoryCard(schema)).join('');
    POLICY_SCHEMA.forEach(schema=>{
      if(schema.custom==='holidays')renderHolidaysPanel(schema.cat);
      if(schema.custom==='timeoff')renderTimeOffPanel(schema.cat);
      if(schema.custom==='geofencing')renderGeofencingPanel(schema.cat);
      if(schema.custom==='compliance')renderCompliancePanel(schema.cat);
    });
    applySearchFilter();
  }

  function renderCategoryCard(schema){
    const resolved=PolicyEngine.getEffectivePolicy(ctx.companyId,editScope.level==='location'?{locationId:editScope.id}:{});
    const fieldsHtml=schema.fields.map(f=>{
      const val=PolicyInheritance.getPath(resolved.value,f.path);
      const source=resolved.sources[f.path]||'platform';
      return renderField(f,val,source,schema.cat);
    }).join('');
    return`<div class="px-cat" data-cat-search="${esc((schema.label+' '+schema.help+' '+schema.fields.map(f=>f.label).join(' ')).toLowerCase())}">
      <div class="px-cat-hdr" data-action="px-toggle-cat">
        <span class="px-cat-icon">${schema.icon}</span>
        <div style="flex:1"><div class="px-cat-title">${esc(schema.label)}</div>${schema.help?`<div class="px-cat-sub">${esc(schema.help)}</div>`:''}</div>
        <span class="px-cat-caret">▾</span>
      </div>
      <div class="px-cat-body">
        <div id="px-issues-${schema.cat}"></div>
        ${fieldsHtml}
        <div id="px-custom-${schema.cat}"></div>
        ${schema.fields.length?`<div class="px-cat-footer">
          <button class="px-btn px-btn-ghost px-btn-sm" data-action="px-view-history" data-cat="${schema.cat}">🕐 Version History</button>
          <button class="px-btn px-btn-primary px-btn-sm" data-action="px-save-cat" data-cat="${schema.cat}">Save ${esc(schema.label)}</button>
        </div>`:''}
      </div>
    </div>`;
  }

  function renderField(f,val,source,catId){
    const srcBadge=`<span class="px-source-badge px-src-${source}">${source}</span>`;
    let ctrl='';
    if(f.type==='toggle'){
      ctrl=`<label class="px-switch"><input type="checkbox" class="px-field-input" data-cat="${catId}" data-path="${f.path}" data-type="toggle" ${val?'checked':''}/><span class="px-switch-slider"></span></label>`;
    }else if(f.type==='select'){
      ctrl=`<select class="px-fs px-field-input" data-cat="${catId}" data-path="${f.path}" data-type="select">${f.options.map(([v,l])=>`<option value="${v}" ${val===v?'selected':''}>${l}</option>`).join('')}</select>`;
    }else{
      ctrl=`<input type="${f.type==='number'?'number':'text'}" class="px-fi px-field-input" data-cat="${catId}" data-path="${f.path}" data-type="${f.type}" value="${val??''}"/>`;
    }
    return`<div class="px-field-row" data-field-search="${esc(f.label.toLowerCase())}">
      <div><div class="px-field-label">${esc(f.label)}</div></div>
      <div class="px-field-ctrl">${srcBadge}${ctrl}</div>
    </div>`;
  }

  function applySearchFilter(){
    document.querySelectorAll('.px-cat').forEach(cat=>{
      const matches=!searchTerm||cat.dataset.catSearch.includes(searchTerm);
      cat.classList.toggle('px-hidden-by-search',!matches);
      if(matches&&searchTerm)cat.classList.add('px-open');
    });
  }

  // ── SAVE ──────────────────────────────────────────────────────
  function saveCategory(catId){
    const inputs=root.querySelectorAll(`.px-field-input[data-cat="${catId}"]`);
    const partial={};
    inputs.forEach(inp=>{
      const path=inp.dataset.path.split('.');
      let val;
      if(inp.dataset.type==='toggle')val=inp.checked;
      else if(inp.dataset.type==='number')val=parseFloat(inp.value)||0;
      else val=inp.value;
      let obj=partial;
      path.forEach((key,i)=>{
        if(i===path.length-1)obj[key]=val;
        else{obj[key]=obj[key]||{};obj=obj[key];}
      });
    });
    // Merge onto the CURRENT override at this scope (not the resolved/inherited
    // value) so we only persist what this level actually changed.
    const existing=PolicyService.getPolicy(editScope.level,editScope.id)||{};
    const merged=PolicyInheritance.deepMerge(existing,partial);
    const result=PolicyEngine.savePolicy(editScope.level,editScope.id,merged,ctx.authorEmail,ctx.companyId);
    const issuesEl=document.getElementById('px-issues-'+catId);
    if(!result.saved){
      issuesEl.innerHTML=result.validation.errors.map(i=>`<div class="px-issue px-issue-error">🚫 ${esc(i.message)}</div>`).join('');
      return;
    }
    issuesEl.innerHTML=result.validation.warnings.map(i=>`<div class="px-issue px-issue-warning">⚠️ ${esc(i.message)}</div>`).join('');
    renderCategories();
  }

  // ── CUSTOM PANELS ────────────────────────────────────────────────
  function renderHolidaysPanel(catId){
    const el=document.getElementById('px-custom-'+catId);
    const rows=HolidayService.listHolidays(ctx.companyId);
    const countryOpts=HolidayService.listCountryProfiles().map(p=>`<option value="${p.code}">${esc(p.name)}</option>`).join('');
    el.innerHTML=`
      <div style="margin-top:8px">
        <div class="px-field-row"><div class="px-field-label">Seed from country calendar</div>
          <div class="px-field-ctrl">
            <select class="px-fs" id="px-hol-country">${countryOpts}</select>
            <input type="number" class="px-fi" id="px-hol-year" value="${new Date().getFullYear()}" style="width:80px"/>
            <button class="px-btn px-btn-ghost px-btn-sm" data-action="px-seed-holidays">Seed</button>
          </div>
        </div>
        <div class="px-tw" style="margin-top:10px"><table><thead><tr><th>Name</th><th>Date</th><th>Scope</th><th>Paid</th><th></th></tr></thead><tbody>
          ${rows.length?rows.map(h=>`<tr><td>${esc(h.name)}</td><td>${h.date}</td><td><span class="px-pill px-pgr">${h.scope}</span></td><td>${h.holidayPayEligible?'✅':'—'}</td><td><button class="px-btn px-btn-ghost px-btn-sm" data-action="px-remove-holiday" data-id="${h.id}">Remove</button></td></tr>`).join(''):'<tr><td colspan="5" style="text-align:center;color:var(--px-s400);padding:16px">No holidays configured yet.</td></tr>'}
        </tbody></table></div>
        <div class="px-field-row" style="margin-top:10px">
          <input type="text" class="px-fi" id="px-hol-name" placeholder="Holiday name" style="width:160px"/>
          <input type="date" class="px-fi" id="px-hol-date" style="width:140px"/>
          <button class="px-btn px-btn-primary px-btn-sm" data-action="px-add-holiday">+ Add</button>
        </div>
      </div>`;
  }
  function seedHolidays(){
    const country=document.getElementById('px-hol-country').value;
    const year=parseInt(document.getElementById('px-hol-year').value);
    const count=HolidayService.seedFromCountry(ctx.companyId,country,year);
    renderCategories();
    alert(`${count} holiday(s) seeded from ${HolidayService.COUNTRY_PROFILES[country].name}.`);
  }
  function addHolidayFromForm(){
    const name=document.getElementById('px-hol-name').value.trim();
    const date=document.getElementById('px-hol-date').value;
    if(!name||!date){alert('Name and date are required.');return;}
    HolidayService.addHoliday(ctx.companyId,{name,date,scope:'company',holidayPayEligible:true});
    renderCategories();
  }
  function removeHoliday(id){
    HolidayService.removeHoliday(id);
    renderCategories();
  }

  function renderTimeOffPanel(catId){
    const el=document.getElementById('px-custom-'+catId);
    const resolved=PolicyEngine.getEffectivePolicy(ctx.companyId,editScope.level==='location'?{locationId:editScope.id}:{});
    const types=resolved.value.timeOff?.types||{};
    el.innerHTML=`<div class="px-tw" style="margin-top:8px"><table><thead><tr><th>Type</th><th>Accrual/yr</th><th>Max Balance</th><th>Carry-Over</th><th>Approval</th></tr></thead><tbody>
      ${Object.entries(types).map(([type,cfg])=>`<tr>
        <td style="text-transform:capitalize;font-weight:600">${type}</td>
        <td>${cfg.accrualDaysPerYear}d</td>
        <td>${cfg.maxBalance}d</td>
        <td>${cfg.carryOverDays}d</td>
        <td>${cfg.requiresApproval?'Required':'Automatic'}</td>
      </tr>`).join('')}
    </tbody></table></div>
    <div class="px-field-row"><div class="px-field-help" style="margin-top:8px">Per-type editing (accrual/balance/carry-over) is available via the policy JSON — a dedicated per-type editor is a natural next iteration of this panel.</div></div>`;
  }

  function renderGeofencingPanel(catId){
    const el=document.getElementById('px-custom-'+catId);
    const locations=(JSON.parse(localStorage.getItem('st3_locations')||'[]')).filter(l=>l.companyId===ctx.companyId);
    const fences=GeofenceService.listGeofences(ctx.companyId);
    el.innerHTML=`<div class="px-tw"><table><thead><tr><th>Location</th><th>Radius</th><th>Center</th></tr></thead><tbody>
      ${locations.map(l=>{
        const f=fences.find(x=>x.locationId===l.id);
        return`<tr><td style="font-weight:600">${esc(l.name)}</td><td>${f?f.radiusMeters+'m':'—'}</td><td>${f?`${f.lat.toFixed(4)}, ${f.lng.toFixed(4)}`:'Not configured'}</td></tr>`;
      }).join('')||'<tr><td colspan="3" style="text-align:center;color:var(--px-s400);padding:16px">No locations to configure yet.</td></tr>'}
    </tbody></table></div>
    <div class="px-field-row" style="margin-top:10px;flex-wrap:wrap">
      <select class="px-fs" id="px-geo-loc">${locations.map(l=>`<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>
      <input type="number" class="px-fi" id="px-geo-lat" placeholder="Latitude" step="0.0001" style="width:110px"/>
      <input type="number" class="px-fi" id="px-geo-lng" placeholder="Longitude" step="0.0001" style="width:110px"/>
      <input type="number" class="px-fi" id="px-geo-radius" placeholder="Radius (m)" value="150" style="width:100px"/>
      <button class="px-btn px-btn-primary px-btn-sm" data-action="px-save-geofence">Save Geofence</button>
    </div>`;
  }
  function saveGeofenceFromForm(){
    const locationId=document.getElementById('px-geo-loc').value;
    const lat=parseFloat(document.getElementById('px-geo-lat').value);
    const lng=parseFloat(document.getElementById('px-geo-lng').value);
    const radiusMeters=parseFloat(document.getElementById('px-geo-radius').value)||150;
    if(!locationId||isNaN(lat)||isNaN(lng)){alert('Location, latitude, and longitude are required.');return;}
    GeofenceService.saveGeofence(ctx.companyId,locationId,{lat,lng,radiusMeters});
    renderCategories();
  }

  function renderCompliancePanel(catId){
    const el=document.getElementById('px-custom-'+catId);
    const resolved=PolicyEngine.getEffectivePolicy(ctx.companyId,editScope.level==='location'?{locationId:editScope.id}:{});
    const current=resolved.value.compliance?.country||'CA';
    el.innerHTML=`<div class="px-field-row">
      <div><div class="px-field-label">Country Compliance Profile</div><div class="px-field-help">Determines the statutory holiday calendar and default labor rules used as a starting point.</div></div>
      <select class="px-fs px-field-input" data-cat="${catId}" data-path="compliance.country" data-type="select">
        ${HolidayService.listCountryProfiles().map(p=>`<option value="${p.code}" ${current===p.code?'selected':''}>${esc(p.name)}</option>`).join('')}
      </select>
    </div>`;
  }

  // ── VERSION HISTORY ────────────────────────────────────────────
  let historyModalEl;
  function ensureAuditModal(){
    if(document.getElementById('px-audit-modal')){historyModalEl=document.getElementById('px-history-modal');return;}
    const auditEl=document.createElement('div');
    auditEl.id='px-audit-modal';auditEl.className='px-modal-ov px-scope';
    auditEl.innerHTML=`<div class="px-modal"><div class="px-modal-hdr"><div class="px-modal-title">Policy Audit Log</div><button class="px-icon-btn" id="px-audit-close">✕</button></div><div class="px-modal-body" id="px-audit-body"></div><div class="px-modal-ft"><button class="px-btn px-btn-ghost" id="px-audit-close2">Close</button></div></div>`;
    document.body.appendChild(auditEl);
    auditEl.querySelectorAll('#px-audit-close,#px-audit-close2').forEach(b=>b.addEventListener('click',()=>auditEl.classList.remove('px-open')));
    auditEl.addEventListener('click',(e)=>{if(e.target===auditEl)auditEl.classList.remove('px-open');});

    historyModalEl=document.createElement('div');
    historyModalEl.id='px-history-modal';historyModalEl.className='px-modal-ov px-scope';
    historyModalEl.innerHTML=`<div class="px-modal"><div class="px-modal-hdr"><div class="px-modal-title" id="px-history-title">Version History</div><button class="px-icon-btn" id="px-history-close">✕</button></div><div class="px-modal-body" id="px-history-body"></div><div class="px-modal-ft"><button class="px-btn px-btn-ghost" id="px-history-close2">Close</button></div></div>`;
    document.body.appendChild(historyModalEl);
    historyModalEl.querySelectorAll('#px-history-close,#px-history-close2').forEach(b=>b.addEventListener('click',()=>historyModalEl.classList.remove('px-open')));
    historyModalEl.addEventListener('click',(e)=>{if(e.target===historyModalEl)historyModalEl.classList.remove('px-open');});
  }
  function openAuditModal(){
    const logs=PolicyService.getAuditLog(ctx.companyId,100);
    document.getElementById('px-audit-body').innerHTML=!logs.length?`<div class="px-empty"><div class="px-empty-icon">📜</div>No policy changes logged yet.</div>`:logs.map(l=>`<div class="px-timeline-item"><div class="px-timeline-dot"></div><div><div style="font-size:12.5px;font-weight:600">${esc(l.summary)}</div><div style="font-size:11px;color:var(--px-s400);margin-top:2px">${esc(l.author)} · ${new Date(l.at).toLocaleString()}</div></div></div>`).join('');
    document.getElementById('px-audit-modal').classList.add('px-open');
  }
  function openHistoryModal(catId){
    const schema=POLICY_SCHEMA.find(s=>s.cat===catId);
    document.getElementById('px-history-title').textContent=`Version History — ${schema?.label||catId}`;
    const versions=PolicyService.getVersionHistory(editScope.level,editScope.id);
    document.getElementById('px-history-body').innerHTML=!versions.length?`<div class="px-empty"><div class="px-empty-icon">🕐</div>No previous versions at this scope yet.</div>`:versions.map(v=>`
      <div class="px-timeline-item">
        <div class="px-timeline-dot"></div>
        <div style="flex:1"><div style="font-size:12.5px;font-weight:600">Snapshot from ${new Date(v.createdAt).toLocaleString()}</div><div style="font-size:11px;color:var(--px-s400);margin-top:2px">by ${esc(v.author)}</div></div>
        <button class="px-btn px-btn-ghost px-btn-sm" data-action="px-rollback" data-cat="${catId}" data-version-id="${v.id}">Rollback</button>
      </div>`).join('');
    document.getElementById('px-history-modal').classList.add('px-open');
  }
  function rollbackVersion(catId,versionId){
    if(!confirm('Roll back to this version? The current state will be saved as a new version first, so this is reversible.'))return;
    PolicyService.rollback(editScope.level,editScope.id,versionId,ctx.authorEmail,ctx.companyId);
    document.getElementById('px-history-modal').classList.remove('px-open');
    renderCategories();
  }

  return{mount};
})();
