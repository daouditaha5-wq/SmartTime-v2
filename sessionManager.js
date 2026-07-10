/* ══════════════════════════════════════════════════════════════════
   SmartTime — sessionManager.js
   ══════════════════════════════════════════════════════════════════
   Bridges a real Supabase session into the SAME localStorage contract
   every existing page already reads:

     st_session = {token, role, expiresAt}
     st_user    = {name, firstName, lastName, email, role, company, avatar}

   This is the key integration decision that let this whole module ship
   without touching app.html's, employee.html's, or organization.html's
   existing auth-guard code at all — they were already written to only
   care about localStorage, never about HOW that localStorage got
   populated. Before this module: login.html wrote it from a hardcoded
   array match. After this module: SessionManager writes it from a real
   Supabase session + the user's actual company_users/profiles rows.

   Every protected page's existing guard (unchanged):
     const s = JSON.parse(localStorage.getItem('st_session')||'null');
     if (!s || Date.now() > s.expiresAt) location.href = 'login.html';
   ══════════════════════════════════════════════════════════════════ */

const SessionManager=(function(){

  const SESSION_KEY='st_session';
  const USER_KEY='st_user';
  const ONBOARDING_KEY='st_onboarding';

  function _get(k){try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}

  // ── WRITE the compatibility-shaped session from a real Supabase session ──
  // `member` is the caller's own company_users row (see userService.js) —
  // this is what supplies `role`/`company`, since Supabase Auth itself
  // knows nothing about SmartTime's org-role or company membership.
  async function establishSession(supabaseSession,profile,member,rememberMe=false){
    const expiresAt=Date.now()+(rememberMe?30*86400000:8*3600000);
    localStorage.setItem(SESSION_KEY,JSON.stringify({
      token:supabaseSession.access_token,
      role:_mapOrgRoleToLegacyRole(member?.orgRole),
      expiresAt,
      supabaseUserId:supabaseSession.user.id,
    }));
    const nameParts=(profile?.full_name||supabaseSession.user.email.split('@')[0]).split(' ');
    localStorage.setItem(USER_KEY,JSON.stringify({
      name:profile?.full_name||supabaseSession.user.email,
      firstName:nameParts[0],
      lastName:nameParts.slice(1).join(' ')||'',
      email:supabaseSession.user.email,
      role:_mapOrgRoleToLegacyRole(member?.orgRole),
      company:member?.companyName||'',
      avatar:(nameParts[0][0]||'U').toUpperCase()+((nameParts[1]||'')[0]||'').toUpperCase(),
    }));
  }

  // The legacy three-tier role (admin/manager/employee) still controls
  // which base app a person lands in (app.html vs employee.html) — that
  // routing logic in login.html is unchanged. The richer 7-tier org role
  // (from the Multi-Tenant module) continues to control fine-grained
  // permissions INSIDE app.html/organization.html, exactly as before.
  function _mapOrgRoleToLegacyRole(orgRole){
    if(['platform_super_admin','company_owner','hr_administrator'].includes(orgRole))return'admin';
    if(['regional_manager','store_manager','supervisor'].includes(orgRole))return'manager';
    return'employee';
  }

  function clearSession(){
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function getSession(){return _get(SESSION_KEY);}
  function getUser(){return _get(USER_KEY);}

  function isAuthenticated(){
    const s=getSession();
    return !!(s&&Date.now()<s.expiresAt);
  }

  // The exact guard every protected page already runs at the top of its
  // script. Exposed here so it CAN be adopted by name in future pages,
  // without requiring existing pages to change today.
  function requireAuth(redirectTo='login.html'){
    if(!isAuthenticated()){
      window.location.href=redirectTo;
      return false;
    }
    return true;
  }

  function markOnboardingPending(){localStorage.setItem(ONBOARDING_KEY,'pending');}
  function isOnboardingPending(){return localStorage.getItem(ONBOARDING_KEY)==='pending';}
  function clearOnboarding(){localStorage.removeItem(ONBOARDING_KEY);}

  return{
    establishSession,clearSession,getSession,getUser,isAuthenticated,requireAuth,
    markOnboardingPending,isOnboardingPending,clearOnboarding,
  };
})();
