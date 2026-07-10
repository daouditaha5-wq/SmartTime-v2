<<<<<<< HEAD
/* ══════════════════════════════════════════════════════════════════
   SmartTime — supabase-config.js
   ══════════════════════════════════════════════════════════════════
   THE single Supabase configuration source. Before this file existed,
   seven different service files (authService.js, subscriptionService.js,
   emailService.js, invitationService.js, notificationService.js,
   policyService.js, analyticsService.js) each reimplemented the same
   "read window.SMARTTIME_SUPABASE_URL/KEY, check the SDK loaded,
   createClient, catch errors" block under a different local variable
   name — genuine duplicated code, found and consolidated here.

   Load this file BEFORE any service file that talks to Supabase (see
   modules.md's load-order table — this is now the one file in the
   project with a real, enforced load-order requirement, since every
   consumer reads SupabaseConfig.getClient() at call time).

   Authentication (and everything else) never initializes before this
   runs — this file's own init() call happens immediately, synchronously,
   at load time, before any other script has a chance to ask for a client.
   ══════════════════════════════════════════════════════════════════ */

const SupabaseConfig=(function(){

  const URL=window.SMARTTIME_SUPABASE_URL||'';
  const KEY=window.SMARTTIME_SUPABASE_KEY||'';
  let client=null,enabled=false,initError=null;

  function init(){
    if(!URL||!KEY){
      initError='not_configured';
      console.warn('[SupabaseConfig] SMARTTIME_SUPABASE_URL/KEY not set — running in local-only mode. See deployment-guide.md.');
      return;
    }
    if(typeof window.supabase==='undefined'){
      initError='sdk_not_loaded';
      console.warn('[SupabaseConfig] Supabase JS SDK not loaded — add the CDN <script> tag before supabase-config.js.');
      return;
    }
    try{
      client=window.supabase.createClient(URL,KEY,{
        auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
      });
      enabled=true;
      console.log('[SupabaseConfig] Connected.');
    }catch(e){
      initError='init_failed';
      console.warn('[SupabaseConfig] Client init failed.',e);
    }
  }
  init(); // runs once, immediately, at script-load time — synchronous and deterministic

  return{
    getClient:()=>client,
    isEnabled:()=>enabled,
    getInitError:()=>initError,
    getUrl:()=>URL,
    // getKey() deliberately not exposed — nothing downstream needs the raw key
    // once the client is built; re-exposing it is an unnecessary widening of
    // where a (public, anon-scoped, safe-by-RLS-design) key is readable from.
  };
})();
=======
window.SMARTTIME_SUPABASE_URL = "https://fukrunjxzvspfndwssgz.supabase.co";

window.SMARTTIME_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ1a3J1bmp4enZzcGZuZHdzc2d6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM2MjU0MTAsImV4cCI6MjA5OTIwMTQxMH0.l4HqVwAmG5CY9bGXAaDJ318SX8SLY0p8sGhFyKyybeo";
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305
