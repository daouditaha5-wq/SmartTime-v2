/* ══════════════════════════════════════════════════════════════════
   SmartTime — realtimeService.js
   ══════════════════════════════════════════════════════════════════
   Two real, working transports:

   1. Cross-tab local realtime (always active, zero config): uses the
      browser's native `storage` event, which fires in every OTHER
      open tab/window of the same origin the instant localStorage
      changes. This is genuinely real-time — not a simulation — for
      anyone with SmartTime open in multiple tabs (e.g. a manager
      dashboard open next to an employee view during a demo).

   2. Supabase Realtime (dormant until configured): subscribes to
      postgres_changes on the `notifications` table, filtered to the
      current company_id, using the same window.SMARTTIME_SUPABASE_URL
      / _KEY pattern already established in app.html and
      organization.html. This is what makes notifications cross-device
      and cross-network once a live Supabase project is connected —
      it is not active in this environment today.

   Host pages call RealtimeSvc.init(companyId, onNotification) once on
   load; onNotification(notification) fires for both transports.
   ══════════════════════════════════════════════════════════════════ */

const RealtimeSvc=(function(){

  let _onNotification=null;
  let _companyId=null;
  const PING_KEY='st4_realtime_ping';

  // ── Transport 1: cross-tab via storage event ──────────────────────
  function _initLocalTransport(){
    window.addEventListener('storage',(e)=>{
      if(e.key!==PING_KEY||!e.newValue)return;
      try{
        const notif=JSON.parse(e.newValue);
        if(notif.companyId!==_companyId)return; // respect tenant isolation even locally
        if(notif.recipientEmail!==window.__smarttimeCurrentEmail)return; // respect recipient targeting
        if(_onNotification)_onNotification(notif);
      }catch{}
    });
  }
  function broadcastLocal(notif){
    // Writing to the same key with a new value is what triggers the
    // `storage` event in other tabs — this tab itself never receives
    // its own storage events (a native browser guarantee), so no
    // duplicate notification for the tab that created it.
    localStorage.setItem(PING_KEY,JSON.stringify(notif));
  }

  // ── Transport 2: Supabase Realtime (dormant without credentials) ──
  let sbRealtimeClient=null,sbRealtimeEnabled=false,sbChannel=null;
  function _initSupabaseTransport(companyId){
    const url=window.SMARTTIME_SUPABASE_URL,key=window.SMARTTIME_SUPABASE_KEY;
    if(!url||!key){console.log('[RealtimeSvc] Supabase not configured — cross-tab local transport only.');return;}
    if(typeof window.supabase==='undefined'){console.warn('[RealtimeSvc] Supabase SDK not loaded — cross-tab local transport only.');return;}
    try{
      sbRealtimeClient=sbRealtimeClient||window.supabase.createClient(url,key);
      sbRealtimeEnabled=true;
      sbChannel=sbRealtimeClient.channel('notifications-'+companyId)
        .on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'company_id=eq.'+companyId},
          (payload)=>{
            const row=payload.new;
            if(row.recipient_email!==window.__smarttimeCurrentEmail)return;
            if(_onNotification)_onNotification({
              id:row.id,companyId:row.company_id,recipientEmail:row.recipient_email,
              category:row.category,title:row.title,body:row.body,priority:row.priority,
              link:row.link,read:row.read,createdAt:row.created_at,
            });
          })
        .subscribe();
      console.log('[RealtimeSvc] Supabase Realtime channel subscribed for company '+companyId);
    }catch(e){console.warn('[RealtimeSvc] Supabase Realtime init failed — local transport only.',e);}
  }

  function init(companyId,onNotification,currentEmail){
    _companyId=companyId;
    _onNotification=onNotification;
    window.__smarttimeCurrentEmail=currentEmail;
    _initLocalTransport();
    _initSupabaseTransport(companyId);
  }

  function teardown(){
    if(sbChannel&&sbRealtimeClient)sbRealtimeClient.removeChannel(sbChannel);
    sbChannel=null;
  }

  function status(){
    return{localTransport:true,supabaseTransport:sbRealtimeEnabled};
  }

  return{init,teardown,broadcastLocal,status};
})();
