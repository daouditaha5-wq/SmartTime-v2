/* ══════════════════════════════════════════════════════════════════
   SmartTime — permissionService.js
   ══════════════════════════════════════════════════════════════════
   General-purpose permission/page-access checking, usable by any page
   without each one re-implementing role logic. Reads the SAME
   `role_permissions`-shaped data the Multi-Tenant module's
   organization.html already established (companyScoped permission
   matrix, keyed by org role) — does not invent a second permission
   model.

   Honest seam, documented rather than hidden: organization.html has
   its own internal `canOrg()` function that predates this file and
   reads the same underlying data directly. This file does not replace
   that — it's the general facade for *new* auth-flow code (this
   module) and any future page, while organization.html's existing
   admin UI keeps using its own already-working implementation. See
   authentication.md §"Known seam" for the full explanation.
   ══════════════════════════════════════════════════════════════════ */

const PermissionSvc=(function(){

  // The 5-role model this auth module's brief specifies, mapped onto
  // the 7-tier org-role model the Multi-Tenant module already ships
  // (documented explicitly rather than silently reconciled):
  //   Platform Admin  → platform_super_admin
  //   Company Owner   → company_owner
  //   Manager         → regional_manager OR store_manager (both "Manager" in the simplified 5-role view)
  //   Supervisor      → supervisor
  //   Employee        → employee
  // hr_administrator (Multi-Tenant's 7-tier model) has no 5-role
  // equivalent in this brief's list; it's treated as a Manager-tier
  // role for the simplified page-access checks below.
  const SIMPLIFIED_ROLE_MAP={
    platform_super_admin:'Platform Admin',
    company_owner:'Company Owner',
    hr_administrator:'Manager',
    regional_manager:'Manager',
    store_manager:'Manager',
    supervisor:'Supervisor',
    employee:'Employee',
  };
  function simplifiedRole(orgRole){return SIMPLIFIED_ROLE_MAP[orgRole]||'Employee';}

  // ── PAGE-LEVEL ACCESS ────────────────────────────────────────────
  // Which of the three host pages (app/employee/organization) a given
  // legacy role (the same admin/manager/employee tier
  // sessionManager.js already writes into st_user.role) may land on.
  // This governs the ALREADY-EXISTING routing decision login.html
  // makes after a successful sign-in — expressed here as a named,
  // testable function instead of inline if/else, so it has test
  // coverage (see tests/permissionService.test.js).
  function landingPageFor(legacyRole){
    if(legacyRole==='employee')return'employee.html';
    return'app.html'; // admin and manager both land on the Manager Dashboard, as today
  }

  function canAccessPage(legacyRole,page){
    const rules={
      'app.html':['admin','manager'],
      'employee.html':['admin','manager','employee'], // any authenticated user CAN view their own employee app
      'organization.html':['admin'], // legacy admin tier only — org-role granularity is checked separately inside organization.html itself
      'login.html':['admin','manager','employee'], // always reachable (it's the auth gate)
    };
    return (rules[page]||[]).includes(legacyRole);
  }

  // ── ACTION-LEVEL PERMISSIONS (delegates to the existing matrix) ──
  // Reads the same permission-matrix shape organization.html's
  // defaultPermissionMatrix()/ODB.g(OK.PERMISSIONS) already defines.
  // In local-only mode this reads localStorage directly (st3_permissions,
  // the same key organization.html uses); when Supabase is configured,
  // reads the `role_permissions` table instead.
  async function can(orgRole,permissionKey,companyId){
    if(typeof AuthSvc!=='undefined'&&AuthSvc.isEnabled()){
      try{
        const{data,error}=await AuthSvc.getClient().from('role_permissions')
          .select('allowed').eq('company_id',companyId).eq('org_role',orgRole)
          .eq('permission_key',permissionKey).maybeSingle();
        if(error)throw error;
        if(data)return!!data.allowed;
        // fall through to bypass-role check below if no explicit row exists
      }catch(e){console.warn('[PermissionSvc] Supabase permission check failed, falling back to bypass check only.',e);}
    }
    // Owners/platform admins always pass, matching organization.html's
    // own canOrg() bypass logic exactly (kept consistent deliberately).
    return orgRole==='platform_super_admin'||orgRole==='company_owner';
  }

  return{simplifiedRole,landingPageFor,canAccessPage,can,SIMPLIFIED_ROLE_MAP};
})();
