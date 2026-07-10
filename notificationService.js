/* ══════════════════════════════════════════════════════════════════
   SmartTime — notificationService.js
   ══════════════════════════════════════════════════════════════════
   Core data layer for the notification system. Loaded by app.html,
   employee.html, and organization.html via a single <script src>.

   Storage design (localStorage, dual-write-ready for Supabase):
     st4_notifications     — array of all notifications, every company
     st4_prefs_<email>     — per-user notification preferences
     st4_announcements     — array of company/store/team announcements
     st4_templates         — event-type → message template map
     st4_logs              — delivery log (channel attempts per notification)
     st4_devices           — registered devices per user (push placeholder)

   Every notification is tagged with companyId AND a recipientEmail.
   All reads are filtered by BOTH, so this respects the multi-tenant
   isolation already established by organization.html — a user only
   ever sees notifications addressed to them, inside their own company.

   This file does not modify or depend on any existing module's
   internals. It only reads st3_members / st3_locations (read-only,
   for audience resolution) which are the same public keys
   organization.html already writes.
   ══════════════════════════════════════════════════════════════════ */

const NS_KEYS={
  NOTIFS:'st4_notifications', PREFS:'st4_prefs_', ANNOUNCE:'st4_announcements',
  TEMPLATES:'st4_templates', LOGS:'st4_logs', DEVICES:'st4_devices',
};

// ── SUPABASE DUAL-WRITE ────────────────────────────────────────────
// Same non-breaking contract as app.html's sbSync and organization.html's
// sb2Sync: local write always happens first and is the source of truth
// for the running app; the Supabase mirror is best-effort and silent
// when no project is configured (zero setup required to use SmartTime).
<<<<<<< HEAD
// Uses the centralized SupabaseConfig (supabase-config.js) rather than its own init block.
const nsSbClient=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getClient():null;
const nsSbEnabled=!!nsSbClient;
=======
const NS_SB_CONFIG={url:window.SMARTTIME_SUPABASE_URL||'',key:window.SMARTTIME_SUPABASE_KEY||''};
let nsSbClient=null,nsSbEnabled=false;
(function initNsSb(){
  if(!NS_SB_CONFIG.url||!NS_SB_CONFIG.key)return;
  if(typeof window.supabase==='undefined'){console.warn('[NotifSvc] Supabase SDK not loaded — local-only mode.');return;}
  try{nsSbClient=window.supabase.createClient(NS_SB_CONFIG.url,NS_SB_CONFIG.key);nsSbEnabled=true;}
  catch(e){console.warn('[NotifSvc] Supabase init failed, local-only mode.',e);}
})();
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
const NS_SB_TABLES={};
NS_SB_TABLES[NS_KEYS.NOTIFS]='notifications';NS_SB_TABLES[NS_KEYS.ANNOUNCE]='announcements';
NS_SB_TABLES[NS_KEYS.TEMPLATES]='notification_templates';NS_SB_TABLES[NS_KEYS.LOGS]='notification_logs';
NS_SB_TABLES[NS_KEYS.DEVICES]='user_devices';
async function nsSbSync(key,rows){
  if(!nsSbEnabled)return;
  const table=NS_SB_TABLES[key];if(!table||!Array.isArray(rows))return;
  try{const{error}=await nsSbClient.from(table).upsert(rows);if(error)throw error;}
  catch(e){console.warn(`[NotifSvc] Supabase sync failed for "${table}"`,e);}
}
async function nsSbSyncPrefs(email,prefs){
  if(!nsSbEnabled)return;
  const rows=Object.entries(prefs).map(([category,p])=>({user_email:email,category,enabled:p.enabled,email:p.email,push:p.push,mobile:p.mobile}));
  try{const{error}=await nsSbClient.from('notification_preferences').upsert(rows,{onConflict:'user_email,company_id,category'});if(error)throw error;}
  catch(e){console.warn('[NotifSvc] Supabase preference sync failed',e);}
}

const NotifSvc=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));nsSbSync(k,v);}
  function _uid(p='ntf'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}

  // ── CATEGORIES ────────────────────────────────────────────────────
  const CATEGORIES=[
    {id:'attendance',label:'Attendance',icon:'⏱'},
    {id:'schedule',label:'Schedule',icon:'📅'},
    {id:'timeoff',label:'Time-Off',icon:'🌴'},
    {id:'announcement',label:'Company Announcements',icon:'📣'},
    {id:'security',label:'Security Alerts',icon:'🔒'},
    {id:'system',label:'System',icon:'⚙️'},
  ];

  // ── DEFAULT PREFERENCES ───────────────────────────────────────────
  function defaultPrefs(){
    const perCategory=()=>({enabled:true,email:true,push:true,mobile:true});
    return{
      attendance:perCategory(),schedule:perCategory(),timeoff:perCategory(),
      announcement:perCategory(),security:perCategory(),system:perCategory(),
    };
  }
  function getPreferences(email){
    return _get(NS_KEYS.PREFS+email)||defaultPrefs();
  }
  function setPreferences(email,prefs){
    _set(NS_KEYS.PREFS+email,prefs);
    nsSbSyncPrefs(email,prefs);
  }
  function categoryEnabled(email,category,channel){
    const p=getPreferences(email);
    const cat=p[category];
    if(!cat)return true;
    if(!cat.enabled)return false;
    if(channel&&cat[channel]===false)return false;
    return true;
  }

  // ── CORE CRUD ─────────────────────────────────────────────────────
  function create({companyId,recipientEmail,category,title,body,priority='normal',link=null,meta=null}){
    if(!categoryEnabled(recipientEmail,category)){
      logDelivery(null,'in_app','skipped_preference');
      return null; // respects the user's own preference — silently skipped, not an error
    }
    const notif={
      id:_uid(),companyId,recipientEmail,category,title,body,priority,link,meta,
      read:false,createdAt:new Date().toISOString(),
    };
    const all=_get(NS_KEYS.NOTIFS)||[];
    all.unshift(notif);
    _set(NS_KEYS.NOTIFS,all.slice(0,2000)); // cap growth
    logDelivery(notif.id,'in_app','delivered');
    // Push/email/mobile are architecture placeholders — logged as queued so the
    // pipeline is visible and testable without a real provider connected.
    ['push','email','mobile'].forEach(ch=>{
      if(categoryEnabled(recipientEmail,category,ch))logDelivery(notif.id,ch,'queued_no_provider');
    });
    if(window.RealtimeSvc)window.RealtimeSvc.broadcastLocal(notif);
    return notif;
  }

  function listFor(email,companyId,{category='all',unreadOnly=false}={}){
    let rows=(_get(NS_KEYS.NOTIFS)||[]).filter(n=>n.recipientEmail===email&&n.companyId===companyId);
    if(category!=='all')rows=rows.filter(n=>n.category===category);
    if(unreadOnly)rows=rows.filter(n=>!n.read);
    return rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  }
  function unreadCount(email,companyId){
    return (_get(NS_KEYS.NOTIFS)||[]).filter(n=>n.recipientEmail===email&&n.companyId===companyId&&!n.read).length;
  }
  function markRead(id){
    const all=_get(NS_KEYS.NOTIFS)||[];
    const ix=all.findIndex(n=>n.id===id);
    if(ix>-1){all[ix].read=true;_set(NS_KEYS.NOTIFS,all);}
  }
  function markAllRead(email,companyId){
    const all=_get(NS_KEYS.NOTIFS)||[];
    all.forEach(n=>{if(n.recipientEmail===email&&n.companyId===companyId)n.read=true;});
    _set(NS_KEYS.NOTIFS,all);
  }
  function remove(id){
    _set(NS_KEYS.NOTIFS,(_get(NS_KEYS.NOTIFS)||[]).filter(n=>n.id!==id));
  }
  function clearAllFor(email,companyId){
    _set(NS_KEYS.NOTIFS,(_get(NS_KEYS.NOTIFS)||[]).filter(n=>!(n.recipientEmail===email&&n.companyId===companyId)));
  }

  // ── DELIVERY LOG (notification_logs) ──────────────────────────────
  function logDelivery(notificationId,channel,status){
    const logs=_get(NS_KEYS.LOGS)||[];
    logs.unshift({id:_uid('log'),notificationId,channel,status,at:new Date().toISOString()});
    _set(NS_KEYS.LOGS,logs.slice(0,3000));
  }
  function getLogs(notificationId){
    return (_get(NS_KEYS.LOGS)||[]).filter(l=>l.notificationId===notificationId);
  }

  // ── DEVICE REGISTRATION (user_devices, push placeholder) ──────────
  function registerDevice(email,platform){
    const devices=_get(NS_KEYS.DEVICES)||[];
    const existing=devices.find(d=>d.email===email&&d.platform===platform);
    if(existing){existing.lastSeenAt=new Date().toISOString();}
    else devices.push({id:_uid('dev'),email,platform,pushToken:null,registeredAt:new Date().toISOString(),lastSeenAt:new Date().toISOString()});
    _set(NS_KEYS.DEVICES,devices);
  }
  function getDevices(email){return (_get(NS_KEYS.DEVICES)||[]).filter(d=>d.email===email);}

  // ── AUDIENCE RESOLUTION (for announcements) ───────────────────────
  // Reads the same st3_members / st3_locations keys organization.html
  // already owns — read-only, no write, no dependency on its internals.
  function resolveAudience(companyId,audience){
    const members=(_get('st3_members')||[]).filter(m=>m.companyId===companyId&&m.status==='active');
    switch(audience.type){
      case 'all': return members.map(m=>m.email);
      case 'location': return members.filter(m=>(m.locationIds||[]).includes(audience.locationId)).map(m=>m.email);
      case 'role': return members.filter(m=>m.orgRole===audience.orgRole).map(m=>m.email);
      case 'specific': return audience.emails||[];
      default: return [];
    }
  }

  // ── ANNOUNCEMENTS ──────────────────────────────────────────────────
  function createAnnouncement({companyId,title,message,priority='normal',audience,expiresAt,createdBy,attachmentName=null}){
    const ann={
      id:_uid('ann'),companyId,title,message,priority,audience,expiresAt,
      attachmentName, createdBy,createdAt:new Date().toISOString(),
    };
    const all=_get(NS_KEYS.ANNOUNCE)||[];
    all.unshift(ann);
    _set(NS_KEYS.ANNOUNCE,all);
    const recipients=resolveAudience(companyId,audience);
    recipients.forEach(email=>{
      create({companyId,recipientEmail:email,category:'announcement',title,body:message,priority,meta:{announcementId:ann.id}});
    });
    return {announcement:ann,recipientCount:recipients.length};
  }
  function listAnnouncements(companyId){
    return (_get(NS_KEYS.ANNOUNCE)||[]).filter(a=>a.companyId===companyId).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  }

  // ── TEMPLATES (notification_templates) ────────────────────────────
  function getTemplates(){return _get(NS_KEYS.TEMPLATES)||{};}
  function setTemplate(eventType,template){
    const t=getTemplates();t[eventType]=template;_set(NS_KEYS.TEMPLATES,t);
  }

  return{
    CATEGORIES,defaultPrefs,getPreferences,setPreferences,categoryEnabled,
    create,listFor,unreadCount,markRead,markAllRead,remove,clearAllFor,
    logDelivery,getLogs,registerDevice,getDevices,
    resolveAudience,createAnnouncement,listAnnouncements,
    getTemplates,setTemplate,
  };
})();
