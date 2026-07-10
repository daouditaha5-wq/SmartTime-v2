/* ══════════════════════════════════════════════════════════════════
   SmartTime — notification-ui.js
   ══════════════════════════════════════════════════════════════════
   Portable bell + panel + toast + preferences + announcement composer
   widget. Mounted once per host page via:

     NotifUI.mount({
       containerEl: document.getElementById('notif-mount'),
       email: currentUserEmail,
       companyId: currentCompanyId,
       canAnnounce: true/false,   // shows "New Announcement" composer entry
     });

   Uses its own addEventListener wiring throughout (no inline
   handlers), so it drops into any host page regardless of that page's
   own conventions, without touching a single line of the host's
   existing code beyond the one mount() call.
   ══════════════════════════════════════════════════════════════════ */

const NotifUI=(function(){

  let ctx={email:null,companyId:null,canAnnounce:false};
  let currentFilter='all';
  let panelEl,badgeEl,bellBtn,listEl,toastWrap;

  function esc(s){const d=document.createElement('div');d.textContent=s||'';return d.innerHTML;}
  function timeAgo(iso){
    const diff=Date.now()-new Date(iso).getTime();
    const mins=Math.floor(diff/60000);
    if(mins<1)return'Just now';
    if(mins<60)return`${mins}m ago`;
    const hrs=Math.floor(mins/60);
    if(hrs<24)return`${hrs}h ago`;
    return`${Math.floor(hrs/24)}d ago`;
  }
  const CAT_ICON={attendance:'⏱',schedule:'📅',timeoff:'🌴',announcement:'📣',security:'🔒',system:'⚙️'};
  const CAT_BG={attendance:'var(--ntf-blue-lt)',schedule:'var(--ntf-purple-lt)',timeoff:'var(--ntf-green-lt)',announcement:'var(--ntf-amber-lt)',security:'var(--ntf-red-lt)',system:'var(--ntf-s100)'};

  function mount({containerEl,email,companyId,canAnnounce=false}){
    ctx={email,companyId,canAnnounce};
    containerEl.innerHTML=buildMarkup();
    containerEl.classList.add('ntf-scope');

    bellBtn=containerEl.querySelector('.ntf-bell-btn');
    badgeEl=containerEl.querySelector('.ntf-badge');
    panelEl=containerEl.querySelector('.ntf-panel');
    listEl=containerEl.querySelector('.ntf-list');

    bellBtn.addEventListener('click',(e)=>{e.stopPropagation();togglePanel();});
    containerEl.querySelector('.ntf-mark-all').addEventListener('click',()=>{
      NotifSvc.markAllRead(ctx.email,ctx.companyId);renderList();updateBadge();
    });
    containerEl.querySelector('.ntf-close-panel').addEventListener('click',()=>closePanel());
    containerEl.querySelectorAll('.ntf-tab').forEach(tab=>{
      tab.addEventListener('click',()=>{
        currentFilter=tab.dataset.cat;
        containerEl.querySelectorAll('.ntf-tab').forEach(t=>t.classList.toggle('ntf-on',t===tab));
        renderList();
      });
    });
    const settingsBtn=containerEl.querySelector('.ntf-open-settings');
    if(settingsBtn)settingsBtn.addEventListener('click',()=>openPreferencesModal());
    const announceBtn=containerEl.querySelector('.ntf-open-announce');
    if(announceBtn)announceBtn.addEventListener('click',()=>openAnnouncementModal());

    document.addEventListener('click',(e)=>{
      if(panelEl&&panelEl.classList.contains('ntf-open')&&!containerEl.contains(e.target))closePanel();
    });

    // Ensure a toast container + modals exist once, globally
    ensureGlobalNodes();

    updateBadge();
    renderList();

    // Real-time wiring: badge/list update + toast on incoming notification
    if(window.RealtimeSvc){
      RealtimeSvc.init(companyId,(notif)=>{
        updateBadge();
        if(panelEl.classList.contains('ntf-open'))renderList();
        showToast(notif);
        bellBtn.classList.remove('ntf-ring');void bellBtn.offsetWidth;bellBtn.classList.add('ntf-ring');
      },email);
    }
  }

  function buildMarkup(){
    return`
      <button class="ntf-bell-btn" title="Notifications">🔔<span class="ntf-badge ntf-hd">0</span></button>
      <div class="ntf-panel">
        <div class="ntf-panel-hdr">
          <div class="ntf-panel-title">Notifications</div>
          <div class="ntf-panel-actions">
            ${ctx.canAnnounce?'<button class="ntf-icon-btn ntf-open-announce" title="New Announcement">📣</button>':''}
            <button class="ntf-icon-btn ntf-open-settings" title="Preferences">⚙️</button>
            <button class="ntf-link-btn ntf-mark-all">Mark all read</button>
            <button class="ntf-icon-btn ntf-close-panel" title="Close">✕</button>
          </div>
        </div>
        <div class="ntf-tabs">
          <div class="ntf-tab ntf-on" data-cat="all">All</div>
          <div class="ntf-tab" data-cat="attendance">⏱ Attendance</div>
          <div class="ntf-tab" data-cat="schedule">📅 Schedule</div>
          <div class="ntf-tab" data-cat="timeoff">🌴 Time-Off</div>
          <div class="ntf-tab" data-cat="announcement">📣 Announcements</div>
          <div class="ntf-tab" data-cat="security">🔒 Security</div>
          <div class="ntf-tab" data-cat="system">⚙️ System</div>
        </div>
        <div class="ntf-list"></div>
        <div class="ntf-panel-ft"><span class="ntf-hint">SmartTime Notifications</span></div>
      </div>`;
  }

  function togglePanel(){panelEl.classList.contains('ntf-open')?closePanel():openPanel();}
  function openPanel(){panelEl.classList.add('ntf-open');renderList();}
  function closePanel(){panelEl.classList.remove('ntf-open');}

  function updateBadge(){
    const n=NotifSvc.unreadCount(ctx.email,ctx.companyId);
    badgeEl.textContent=n>99?'99+':n;
    badgeEl.classList.toggle('ntf-hd',n===0);
  }

  function renderList(){
    const rows=NotifSvc.listFor(ctx.email,ctx.companyId,{category:currentFilter});
    if(!rows.length){
      listEl.innerHTML=`<div class="ntf-empty"><div class="ntf-empty-icon">🔔</div><div class="ntf-empty-text">No notifications${currentFilter!=='all'?' in this category':''} yet.</div></div>`;
      return;
    }
    listEl.innerHTML=rows.map(n=>`
      <div class="ntf-item ${n.read?'':'ntf-unread'}" data-id="${n.id}">
        <div class="ntf-item-icon" style="background:${CAT_BG[n.category]||'var(--ntf-s100)'}">${CAT_ICON[n.category]||'🔔'}</div>
        <div class="ntf-item-body">
          <div class="ntf-item-title">${!n.read?'<span class="ntf-item-dot"></span>':''}${esc(n.title)}</div>
          <div class="ntf-item-text">${esc(n.body)}</div>
          <div class="ntf-item-time">${timeAgo(n.createdAt)}</div>
        </div>
        <button class="ntf-item-del" title="Delete" data-del="${n.id}">✕</button>
      </div>`).join('');

    listEl.querySelectorAll('.ntf-item').forEach(item=>{
      item.addEventListener('click',(e)=>{
        if(e.target.closest('[data-del]'))return;
        NotifSvc.markRead(item.dataset.id);
        updateBadge();
        item.classList.remove('ntf-unread');
        item.querySelector('.ntf-item-dot')?.remove();
      });
    });
    listEl.querySelectorAll('[data-del]').forEach(btn=>{
      btn.addEventListener('click',(e)=>{
        e.stopPropagation();
        NotifSvc.remove(btn.dataset.del);
        renderList();updateBadge();
      });
    });
  }

  // ── TOASTS ──────────────────────────────────────────────────────
  function showToast(notif){
    const t=document.createElement('div');
    t.className='ntf-toast';
    t.innerHTML=`<div class="ntf-toast-icon" style="background:${CAT_BG[notif.category]||'var(--ntf-s100)'}">${CAT_ICON[notif.category]||'🔔'}</div><div><div class="ntf-toast-title">${esc(notif.title)}</div><div class="ntf-toast-body">${esc(notif.body)}</div></div>`;
    t.addEventListener('click',()=>{NotifSvc.markRead(notif.id);t.remove();});
    toastWrap.appendChild(t);
    setTimeout(()=>{t.classList.add('ntf-toast-out');setTimeout(()=>t.remove(),300);},5000);
  }

  // ── GLOBAL NODES (toast wrap + modals, created once) ──────────────
  let prefModalEl,announceModalEl;
  function ensureGlobalNodes(){
    if(!document.querySelector('.ntf-toast-wrap')){
      toastWrap=document.createElement('div');
      toastWrap.className='ntf-toast-wrap ntf-scope';
      document.body.appendChild(toastWrap);
    }else toastWrap=document.querySelector('.ntf-toast-wrap');

    if(!document.getElementById('ntf-pref-modal')){
      prefModalEl=document.createElement('div');
      prefModalEl.id='ntf-pref-modal';
      prefModalEl.className='ntf-modal-ov ntf-scope';
      prefModalEl.innerHTML=`
        <div class="ntf-modal">
          <div class="ntf-modal-hdr"><div class="ntf-modal-title">Notification Preferences</div><button class="ntf-icon-btn ntf-pref-close">✕</button></div>
          <div class="ntf-modal-body" id="ntf-pref-body"></div>
          <div class="ntf-modal-ft"><button class="ntf-btn ntf-btn-primary ntf-pref-save">Save Preferences</button></div>
        </div>`;
      document.body.appendChild(prefModalEl);
      prefModalEl.querySelector('.ntf-pref-close').addEventListener('click',()=>prefModalEl.classList.remove('ntf-open'));
      prefModalEl.addEventListener('click',(e)=>{if(e.target===prefModalEl)prefModalEl.classList.remove('ntf-open');});
      prefModalEl.querySelector('.ntf-pref-save').addEventListener('click',savePreferences);
    }else prefModalEl=document.getElementById('ntf-pref-modal');

    if(!document.getElementById('ntf-announce-modal')){
      announceModalEl=document.createElement('div');
      announceModalEl.id='ntf-announce-modal';
      announceModalEl.className='ntf-modal-ov ntf-scope';
      announceModalEl.innerHTML=`
        <div class="ntf-modal">
          <div class="ntf-modal-hdr"><div class="ntf-modal-title">New Announcement</div><button class="ntf-icon-btn ntf-announce-close">✕</button></div>
          <div class="ntf-modal-body">
            <div class="ntf-fg"><label class="ntf-fl">Title *</label><input type="text" class="ntf-fi" id="ntf-ann-title" placeholder="e.g. Holiday hours update"/></div>
            <div class="ntf-fg"><label class="ntf-fl">Message *</label><textarea class="ntf-fta" id="ntf-ann-msg" placeholder="Write your announcement…"></textarea></div>
            <div class="ntf-fg"><label class="ntf-fl">Priority</label>
              <select class="ntf-fs" id="ntf-ann-priority"><option value="low">Low</option><option value="normal" selected>Normal</option><option value="high">High</option></select>
            </div>
            <div class="ntf-fg"><label class="ntf-fl">Audience</label>
              <div class="ntf-audience-grid">
                <div class="ntf-audience-opt ntf-on" data-aud="all">All Employees</div>
                <div class="ntf-audience-opt" data-aud="location">Specific Location</div>
                <div class="ntf-audience-opt" data-aud="role">Specific Role</div>
                <div class="ntf-audience-opt" data-aud="specific">Specific Employees</div>
              </div>
            </div>
            <div class="ntf-fg ntf-hd" id="ntf-ann-loc-wrap"><label class="ntf-fl">Location</label><select class="ntf-fs" id="ntf-ann-loc"></select></div>
            <div class="ntf-fg ntf-hd" id="ntf-ann-role-wrap"><label class="ntf-fl">Role</label><select class="ntf-fs" id="ntf-ann-role"></select></div>
            <div class="ntf-fg ntf-hd" id="ntf-ann-emp-wrap"><label class="ntf-fl">Employees</label><div id="ntf-ann-emp-list" style="max-height:120px;overflow-y:auto;border:1.5px solid var(--ntf-s200);border-radius:var(--ntf-r);padding:8px"></div></div>
            <div class="ntf-fg"><label class="ntf-fl">Expiration Date</label><input type="date" class="ntf-fi" id="ntf-ann-expires"/></div>
            <div class="ntf-fg"><label class="ntf-fl">Attachment</label><div class="ntf-attach-placeholder">📎 File attachments are on the roadmap — this is a placeholder.</div></div>
          </div>
          <div class="ntf-modal-ft"><button class="ntf-btn ntf-btn-ghost ntf-announce-close">Cancel</button><button class="ntf-btn ntf-btn-primary ntf-announce-send">Send Announcement</button></div>
        </div>`;
      document.body.appendChild(announceModalEl);
      announceModalEl.querySelectorAll('.ntf-announce-close').forEach(b=>b.addEventListener('click',()=>announceModalEl.classList.remove('ntf-open')));
      announceModalEl.addEventListener('click',(e)=>{if(e.target===announceModalEl)announceModalEl.classList.remove('ntf-open');});
      announceModalEl.querySelectorAll('.ntf-audience-opt').forEach(opt=>{
        opt.addEventListener('click',()=>{
          announceModalEl.querySelectorAll('.ntf-audience-opt').forEach(o=>o.classList.toggle('ntf-on',o===opt));
          ['ntf-ann-loc-wrap','ntf-ann-role-wrap','ntf-ann-emp-wrap'].forEach(id=>document.getElementById(id).classList.add('ntf-hd'));
          if(opt.dataset.aud==='location')document.getElementById('ntf-ann-loc-wrap').classList.remove('ntf-hd');
          if(opt.dataset.aud==='role')document.getElementById('ntf-ann-role-wrap').classList.remove('ntf-hd');
          if(opt.dataset.aud==='specific')document.getElementById('ntf-ann-emp-wrap').classList.remove('ntf-hd');
        });
      });
      announceModalEl.querySelector('.ntf-announce-send').addEventListener('click',sendAnnouncement);
    }else announceModalEl=document.getElementById('ntf-announce-modal');
  }

  // ── PREFERENCES MODAL ──────────────────────────────────────────────
  function openPreferencesModal(){
    closePanel();
    const prefs=NotifSvc.getPreferences(ctx.email);
    const body=document.getElementById('ntf-pref-body');
    body.innerHTML=NotifSvc.CATEGORIES.map(cat=>{
      const p=prefs[cat.id]||{enabled:true,email:true,push:true,mobile:true};
      return`<div class="ntf-pref-row">
        <div class="ntf-pref-icon">${cat.icon}</div>
        <div style="flex:1">
          <div class="ntf-pref-label">${cat.label}</div>
          <div class="ntf-pref-channels">
            <label class="ntf-pref-chan"><input type="checkbox" class="ntf-chan-cb" data-cat="${cat.id}" data-chan="email" ${p.email?'checked':''} style="accent-color:var(--ntf-blue)"/> Email</label>
            <label class="ntf-pref-chan"><input type="checkbox" class="ntf-chan-cb" data-cat="${cat.id}" data-chan="push" ${p.push?'checked':''} style="accent-color:var(--ntf-blue)"/> Push</label>
            <label class="ntf-pref-chan"><input type="checkbox" class="ntf-chan-cb" data-cat="${cat.id}" data-chan="mobile" ${p.mobile?'checked':''} style="accent-color:var(--ntf-blue)"/> Mobile</label>
          </div>
        </div>
        <label class="ntf-switch"><input type="checkbox" class="ntf-enable-cb" data-cat="${cat.id}" ${p.enabled?'checked':''}/><span class="ntf-switch-slider"></span></label>
      </div>`;
    }).join('');
    document.getElementById('ntf-pref-modal').classList.add('ntf-open');
  }
  function savePreferences(){
    const prefs=NotifSvc.getPreferences(ctx.email);
    document.querySelectorAll('.ntf-enable-cb').forEach(cb=>{
      if(!prefs[cb.dataset.cat])prefs[cb.dataset.cat]={};
      prefs[cb.dataset.cat].enabled=cb.checked;
    });
    document.querySelectorAll('.ntf-chan-cb').forEach(cb=>{
      if(!prefs[cb.dataset.cat])prefs[cb.dataset.cat]={};
      prefs[cb.dataset.cat][cb.dataset.chan]=cb.checked;
    });
    NotifSvc.setPreferences(ctx.email,prefs);
    document.getElementById('ntf-pref-modal').classList.remove('ntf-open');
  }

  // ── ANNOUNCEMENT COMPOSER ──────────────────────────────────────────
  function openAnnouncementModal(){
    closePanel();
    function _get(k){try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}
    const locations=(_get('st3_locations')||[]).filter(l=>l.companyId===ctx.companyId);
    const members=(_get('st3_members')||[]).filter(m=>m.companyId===ctx.companyId);
    const locSel=document.getElementById('ntf-ann-loc');
    locSel.innerHTML=locations.map(l=>`<option value="${l.id}">${esc(l.name)}</option>`).join('');
    const roleSel=document.getElementById('ntf-ann-role');
    roleSel.innerHTML=['company_owner','hr_administrator','regional_manager','store_manager','supervisor','employee'].map(r=>`<option value="${r}">${r.replace(/_/g,' ')}</option>`).join('');
    document.getElementById('ntf-ann-emp-list').innerHTML=members.map(m=>`<label style="display:flex;align-items:center;gap:8px;padding:4px 2px;font-size:12.5px;cursor:pointer"><input type="checkbox" class="ntf-ann-emp-cb" value="${esc(m.email)}" style="accent-color:var(--ntf-blue)"/> ${esc(m.name)}</label>`).join('');
    document.getElementById('ntf-ann-title').value='';
    document.getElementById('ntf-ann-msg').value='';
    document.getElementById('ntf-ann-priority').value='normal';
    document.getElementById('ntf-ann-expires').value='';
    document.getElementById('ntf-announce-modal').classList.add('ntf-open');
  }
  function sendAnnouncement(){
    const title=document.getElementById('ntf-ann-title').value.trim();
    const message=document.getElementById('ntf-ann-msg').value.trim();
    if(!title||!message){alert('Title and message are required.');return;}
    const audType=document.querySelector('.ntf-audience-opt.ntf-on')?.dataset.aud||'all';
    let audience={type:audType};
    if(audType==='location')audience.locationId=document.getElementById('ntf-ann-loc').value;
    if(audType==='role')audience.orgRole=document.getElementById('ntf-ann-role').value;
    if(audType==='specific')audience.emails=Array.from(document.querySelectorAll('.ntf-ann-emp-cb:checked')).map(cb=>cb.value);
    const result=NotifSvc.createAnnouncement({
      companyId:ctx.companyId,title,message,priority:document.getElementById('ntf-ann-priority').value,
      audience,expiresAt:document.getElementById('ntf-ann-expires').value||null,createdBy:ctx.email,
    });
    document.getElementById('ntf-announce-modal').classList.remove('ntf-open');
    updateBadge();
    alert(`Announcement sent to ${result.recipientCount} recipient(s).`);
  }

  return{mount,openPreferencesModal,openAnnouncementModal};
})();
