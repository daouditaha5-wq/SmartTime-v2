/* ══════════════════════════════════════════════════════════════════
   SmartTime — authService.js
   ══════════════════════════════════════════════════════════════════
   THE ONLY FILE THAT TALKS TO supabase.auth.*. Replaces the demo
   credential array that used to live in login.html entirely — there
   is no local fallback "fake login" path in this file. If Supabase
   isn't configured, every method below fails closed with a clear
   'not_configured' error rather than pretending to authenticate
   someone. That fail-closed behavior is deliberate: the entire point
   of this module is that client-side credential checking was the
   security vulnerability being removed (see security.md §2.1) —
   re-adding a "local-only fallback that fakes success" would recreate
   the exact same hole under a different name.

   Every other page's auth guard (app.html/employee.html/
   organization.html) is UNCHANGED by this module — they already only
   read the st_session/st_user localStorage contract. sessionManager.js
   is what writes that contract now, sourced from a real Supabase
   session instead of a hardcoded array match.
   ══════════════════════════════════════════════════════════════════ */

const AuthSvc=(function(){

<<<<<<< HEAD
  // Uses the centralized SupabaseConfig (supabase-config.js) rather than
  // its own init block — see that file's header for why this
  // consolidation happened. The shared client already includes the
  // auth session options (persistSession/autoRefreshToken/
  // detectSessionInUrl) every consumer needs, so no separate client is
  // created here.
  const client=(typeof SupabaseConfig!=='undefined')?SupabaseConfig.getClient():null;
  const enabled=!!client;
  const initError=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getInitError():'not_configured';
  if(typeof SupabaseConfig==='undefined'){
    console.warn('[AuthSvc] supabase-config.js not loaded — it must load before authService.js. See modules.md.');
  }
=======
  const SB_CONFIG={url:window.SMARTTIME_SUPABASE_URL||'',key:window.SMARTTIME_SUPABASE_KEY||''};
  let client=null,enabled=false,initError=null;

  (function init(){
    if(!SB_CONFIG.url||!SB_CONFIG.key){
      initError='not_configured';
      console.warn('[AuthSvc] SMARTTIME_SUPABASE_URL/KEY not set — authentication is unavailable until configured. See deployment-guide.md.');
      return;
    }
    if(typeof window.supabase==='undefined'){
      initError='sdk_not_loaded';
      console.warn('[AuthSvc] Supabase JS SDK not loaded — add the CDN script tag before authService.js. See deployment-guide.md.');
      return;
    }
    try{
      client=window.supabase.createClient(SB_CONFIG.url,SB_CONFIG.key,{
        auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
      });
      enabled=true;
    }catch(e){
      initError='init_failed';
      console.warn('[AuthSvc] Supabase client init failed.',e);
    }
  })();
>>>>>>> 576acae329c3ef1893ec2d25c1379b0025954305

  function isEnabled(){return enabled;}
  function getInitError(){return initError;}

  // ── SIGN UP (Company Owner registering a new company) ────────────
  async function signUp({email,password,fullName}){
    if(!enabled)return{error:{code:'not_configured',message:'Authentication is not configured for this deployment. Contact your administrator.'}};
    const{data,error}=await client.auth.signUp({
      email,password,
      options:{data:{full_name:fullName}},
    });
    if(error)return{error:{code:error.status||'signup_failed',message:error.message}};
    return{data}; // data.user.email_confirmed_at is null until they verify — see userService.js
  }

  // ── SIGN IN ────────────────────────────────────────────────────────
  async function signInWithPassword({email,password}){
    if(!enabled)return{error:{code:'not_configured',message:'Authentication is not configured for this deployment. Contact your administrator.'}};
    const{data,error}=await client.auth.signInWithPassword({email,password});
    if(error)return{error:{code:error.status||'signin_failed',message:_friendlyError(error)}};
    return{data};
  }

  function _friendlyError(error){
    // Deliberately generic for credential errors — never reveal whether
    // the email exists or the password was wrong specifically (see
    // security.md §2.1 / testing.md's "no user enumeration" test case).
    const msg=(error.message||'').toLowerCase();
    if(msg.includes('invalid login credentials'))return'Invalid email or password.';
    if(msg.includes('email not confirmed'))return'Please verify your email address before signing in. Check your inbox for the verification link.';
    if(msg.includes('rate limit'))return'Too many attempts. Please wait a few minutes and try again.';
    return error.message||'Sign in failed. Please try again.';
  }

  // ── SIGN OUT ─────────────────────────────────────────────────────
  async function signOut(){
    if(!enabled)return{error:{code:'not_configured'}};
    const{error}=await client.auth.signOut();
    return error?{error:{code:'signout_failed',message:error.message}}:{success:true};
  }

  // ── SESSION ──────────────────────────────────────────────────────
  async function getSession(){
    if(!enabled)return{session:null};
    const{data,error}=await client.auth.getSession();
    if(error)return{session:null,error};
    return{session:data.session};
  }

  function onAuthStateChange(callback){
    if(!enabled)return{unsubscribe:()=>{}};
    const{data}=client.auth.onAuthStateChange((event,session)=>callback(event,session));
    return{unsubscribe:()=>data.subscription.unsubscribe()};
  }

  // ── PASSWORD RESET ──────────────────────────────────────────────
  async function resetPasswordForEmail(email,redirectTo){
    if(!enabled)return{error:{code:'not_configured',message:'Authentication is not configured for this deployment.'}};
    const{error}=await client.auth.resetPasswordForEmail(email,{redirectTo});
    // Always report success to the caller regardless of whether the email
    // exists — this is the standard anti-enumeration pattern; Supabase
    // itself follows this too (it doesn't error on unknown emails).
    return error?{error:{code:'reset_failed',message:error.message}}:{success:true};
  }
  async function updatePassword(newPassword){
    if(!enabled)return{error:{code:'not_configured'}};
    const{error}=await client.auth.updateUser({password:newPassword});
    return error?{error:{code:'update_failed',message:error.message}}:{success:true};
  }

  // ── EMAIL VERIFICATION ────────────────────────────────────────────
  async function resendVerificationEmail(email){
    if(!enabled)return{error:{code:'not_configured'}};
    const{error}=await client.auth.resend({type:'signup',email});
    return error?{error:{code:'resend_failed',message:error.message}}:{success:true};
  }

  // ── INVITATION ACCEPTANCE (employee sets their password) ─────────
  // Used from the "accept invitation" flow — the person already has a
  // Supabase-issued invite/recovery link (magic link) open; this sets
  // their real password to complete activation.
  async function completeInviteSignup(newPassword){
    return updatePassword(newPassword);
  }

  return{
    isEnabled,getInitError,
    signUp,signInWithPassword,signOut,
    getSession,onAuthStateChange,
    resetPasswordForEmail,updatePassword,
    resendVerificationEmail,completeInviteSignup,
    getClient:()=>client, // escape hatch for userService.js's profile queries
  };
})();
