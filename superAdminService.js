/* ══════════════════════════════════════════════════════════════════
   SmartTime — superAdminService.js
   ══════════════════════════════════════════════════════════════════
   Platform-wide queries across ALL companies — MRR/ARR, total
   customers, trials, churn. This is the one legitimate place in
   SmartTime that reads across the tenant boundary every RLS policy
   elsewhere in the project exists to enforce. Access is gated by the
   'platform_super_admin' org role specifically (not 'company_owner' —
   see auth_has_permission()'s bypass in supabase_schema.sql, which
   already treats platform_super_admin as a distinct, higher tier).

   In local-only mode this aggregates every company in localStorage
   (there's only ever one browser's data, so "all companies" is
   whatever that browser has seeded/created — a faithful, if narrow,
   preview of what the real cross-tenant view will show once connected
   to a live Supabase project with real customers in it).
   ══════════════════════════════════════════════════════════════════ */

const SuperAdminSvc=(function(){

  function _get(k){try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}

  function _requirePlatformAdmin(){
    // Mirrors the same fail-closed discipline as permissionService.js's
    // can() — this function refuses to compute anything if the caller
    // isn't actually a platform admin, rather than trusting the caller
    // to have already checked.
    try{
      const user=JSON.parse(localStorage.getItem('st_user'));
      const members=_get('st3_members')||[];
      const member=members.find(m=>m.email===user?.email&&m.orgRole==='platform_super_admin');
      return!!member;
    }catch{return false;}
  }

  function getPlatformOverview(){
    if(!_requirePlatformAdmin())return{error:'Platform Admin access required.'};

    const companies=_get('st3_companies')||[];
    const subs=(typeof SubscriptionSvc!=='undefined'?SubscriptionSvc.SK.SUBSCRIPTIONS:'st7_subscriptions');
    const subscriptions=_get(subs)||[];
    const members=_get('st3_members')||[];

    let mrr=0;
    const stateCount={trial:0,active:0,past_due:0,suspended:0,cancelled:0,archived:0};
    subscriptions.forEach(s=>{
      stateCount[s.state]=(stateCount[s.state]||0)+1;
      if(s.state==='active'&&typeof SubscriptionSvc!=='undefined'){
        const plan=SubscriptionSvc.getPlan(s.planId);
        const monthlyEquivalent=s.billingCycle==='yearly'?(plan.priceYearly||0)/12:(plan.priceMonthly||0);
        mrr+=monthlyEquivalent;
      }
    });

    return{
      totalCompanies:companies.length,
      mrr:Math.round(mrr*100)/100,
      arr:Math.round(mrr*12*100)/100,
      activeSubscriptions:stateCount.active,
      trialCompanies:stateCount.trial,
      pastDueCompanies:stateCount.past_due,
      cancelledCompanies:stateCount.cancelled+stateCount.archived,
      totalEmployees:members.length,
      totalManagers:members.filter(m=>['company_owner','hr_administrator','regional_manager','store_manager'].includes(m.orgRole)).length,
      planBreakdown:companies.map(c=>{
        const sub=subscriptions.find(s=>s.companyId===c.id);
        return{companyId:c.id,companyName:c.name,planId:sub?.planId||'starter',state:sub?.state||'trial'};
      }),
    };
  }

  function listAllCompanies(){
    if(!_requirePlatformAdmin())return{error:'Platform Admin access required.',companies:[]};
    const companies=_get('st3_companies')||[];
    const subscriptions=_get('st7_subscriptions')||[];
    const members=_get('st3_members')||[];
    return{companies:companies.map(c=>({
      ...c,
      subscription:subscriptions.find(s=>s.companyId===c.id)||null,
      memberCount:members.filter(m=>m.companyId===c.id&&m.status==='active').length,
    }))};
  }

  return{getPlatformOverview,listAllCompanies,_requirePlatformAdmin};
})();
