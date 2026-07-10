/* ══════════════════════════════════════════════════════════════════
   SmartTime — userService.js
   ══════════════════════════════════════════════════════════════════
   Implements the identity chain the brief specifies:

     auth.users  →  profiles  →  organizations (companies)  →  employees

   `profiles` is new (this module). `company_users` — already built by
   the Multi-Tenant module — IS the "organization_users" join table
   this brief describes; it is NOT duplicated here under a second name.
   `employees` (Attendance/Scheduling module) is linked to a profile by
   email match, the same convention Multi-Tenant already established
   for `company_users` ↔ `employees`.

   This file is the only one that queries `profiles`/`company_users`
   directly on behalf of the auth flow — organization.html's own code
   continues to read those tables the way it always has for its admin
   UI; this service exists specifically for what login.html and the
   onboarding flow need at sign-up/sign-in time.
   ══════════════════════════════════════════════════════════════════ */

const UserSvc=(function(){

  function client(){return AuthSvc.getClient();}

  // ── PROFILE ──────────────────────────────────────────────────────
  // A `profiles` row is auto-created by a database trigger the moment
  // a new auth.users row is inserted (see supabase_schema.sql
  // "handle_new_user" trigger) — this mirrors the standard, documented
  // Supabase Auth pattern rather than inventing a custom one. This
  // function fetches that row; it does not create it.
  async function getProfile(userId){
    if(!AuthSvc.isEnabled())return{error:{code:'not_configured'}};
    const{data,error}=await client().from('profiles').select('*').eq('id',userId).single();
    if(error)return{error};
    return{profile:data};
  }

  async function updateProfile(userId,{fullName,avatarUrl}){
    if(!AuthSvc.isEnabled())return{error:{code:'not_configured'}};
    const{data,error}=await client().from('profiles').update({
      full_name:fullName,avatar_url:avatarUrl,updated_at:new Date().toISOString(),
    }).eq('id',userId).select().single();
    return error?{error}:{profile:data};
  }

  // ── COMPANY MEMBERSHIP (reads the existing company_users table) ──
  async function getMembership(userId){
    if(!AuthSvc.isEnabled())return{error:{code:'not_configured'}};
    const{data,error}=await client().from('company_users')
      .select('*, companies(name)')
      .eq('user_id',userId)
      .eq('status','active')
      .limit(1)
      .maybeSingle();
    if(error)return{error};
    if(!data)return{member:null};
    return{member:{
      id:data.id,companyId:data.company_id,orgRole:data.org_role,
      status:data.status,locationIds:data.location_ids||[],
      companyName:data.companies?.name||'',
    }};
  }

  // Returns ALL companies a user belongs to — powers the Company
  // Switcher in organization.html, and lets login route someone who
  // belongs to more than one company sensibly (defaults to the first
  // active membership found; organization.html's existing switcher
  // handles the rest, unchanged).
  async function getAllMemberships(userId){
    if(!AuthSvc.isEnabled())return{error:{code:'not_configured'},memberships:[]};
    const{data,error}=await client().from('company_users')
      .select('*, companies(name)')
      .eq('user_id',userId)
      .eq('status','active');
    if(error)return{error,memberships:[]};
    return{memberships:(data||[]).map(d=>({
      id:d.id,companyId:d.company_id,orgRole:d.org_role,
      companyName:d.companies?.name||'',
    }))};
  }

  // ── COMPANY ONBOARDING (Company Owner registering a brand-new company) ──
  // Mirrors the exact shape organization.html's seedOrg()/saveNewCompany()
  // already write to localStorage in local-only mode — this is the
  // Supabase-backed equivalent of that same operation, run once at signup.
  async function createCompanyForNewOwner(userId,{companyName,industry}){
    if(!AuthSvc.isEnabled())return{error:{code:'not_configured'}};
    const companyId='co_'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
    const{error:coError}=await client().from('companies').insert({
      id:companyId,name:companyName,industry:industry||'other',
      logo_initials:companyName.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase(),
      plan:'starter',
    });
    if(coError)return{error:coError};

    const{error:memberError}=await client().from('company_users').insert({
      id:'mem_'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),
      company_id:companyId,user_id:userId,
      email:(await client().auth.getUser()).data.user.email,
      org_role:'company_owner',status:'active',
    });
    if(memberError)return{error:memberError};

    return{companyId};
  }

  // ── EMPLOYEE RECORD LINK ──────────────────────────────────────────
  // Bridges a newly-activated account to an existing `employees` row
  // (created ahead of time by a manager via app.html's Employee
  // Management page) by matching email — the same convention the
  // Multi-Tenant module already uses to bridge company_users ↔
  // employees for the local-only seed data.
  async function linkToEmployeeRecord(email,companyId){
    if(!AuthSvc.isEnabled())return{error:{code:'not_configured'}};
    const{data,error}=await client().from('employees')
      .select('*').eq('email',email).eq('company_id',companyId).maybeSingle();
    if(error)return{error};
    return{employee:data||null}; // null is valid — not every user has a linked employee record (e.g. a Platform Admin)
  }

  return{
    getProfile,updateProfile,
    getMembership,getAllMemberships,
    createCompanyForNewOwner,linkToEmployeeRecord,
  };
})();
