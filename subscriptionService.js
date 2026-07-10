/* ══════════════════════════════════════════════════════════════════
   SmartTime — subscriptionService.js
   ══════════════════════════════════════════════════════════════════
   Plan definitions, usage limits, and subscription lifecycle state —
   the pure data/logic layer every billing-aware page and guard reads
   from. Does not call Stripe directly (see stripeService.js) and does
   not render UI (see billing.html) — this is the single source of
   truth for "what does this company's plan actually allow."

   Storage: st7_* namespace (zero collision with st2_/st3_/st4_/st5_/
   st6_ from prior modules). Dual-writes to Supabase using the same
   established pattern as every other service file in this project.
   ══════════════════════════════════════════════════════════════════ */

const SubscriptionSvc=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));subSbSync(k,v);}
  function _uid(p='sub'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}

  const SK={
    SUBSCRIPTIONS:'st7_subscriptions', USAGE:'st7_usage',
    TRIAL_HISTORY:'st7_trial_history',
  };

  // ── SUPABASE DUAL-WRITE — uses the centralized SupabaseConfig (supabase-config.js) ──
  const subSbClient=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getClient():null;
  const subSbEnabled=!!subSbClient;
  const SUB_SB_TABLES={};
  SUB_SB_TABLES[SK.SUBSCRIPTIONS]='subscriptions';SUB_SB_TABLES[SK.USAGE]='subscription_usage';
  SUB_SB_TABLES[SK.TRIAL_HISTORY]='trial_history';
  async function subSbSync(key,rows){
    if(!subSbEnabled)return;
    const table=SUB_SB_TABLES[key];if(!table||!Array.isArray(rows))return;
    try{const{error}=await subSbClient.from(table).upsert(rows);if(error)throw error;}
    catch(e){console.warn(`[SubscriptionSvc] Supabase sync failed for "${table}"`,e);}
  }

  // ══════════════════════════════════════════════════════════════
  // PLAN CATALOG — data, not code. A new plan is a new entry here,
  // never a new code branch (same design principle as
  // holidayService.js's COUNTRY_PROFILES).
  // ══════════════════════════════════════════════════════════════
  const PLANS={
    starter:{
      id:'starter',label:'Starter',
      priceMonthly:39,priceYearly:390, // yearly = 2 months free, standard SaaS convention
      limits:{maxEmployees:10,maxLocations:1,maxManagers:2,storageMB:500},
      features:{analytics:false,workforceIntelligence:false,advancedReports:false,notifications:true,nfc:true,gps:true,apiAccess:false},
      supportLevel:'email',
      trialDays:14,
    },
    professional:{
      id:'professional',label:'Professional',
      priceMonthly:79,priceYearly:790,
      limits:{maxEmployees:25,maxLocations:3,maxManagers:5,storageMB:2000},
      features:{analytics:true,workforceIntelligence:false,advancedReports:true,notifications:true,nfc:true,gps:true,apiAccess:false},
      supportLevel:'email',
      trialDays:14,
    },
    business:{
      id:'business',label:'Business',
      priceMonthly:149,priceYearly:1490,
      limits:{maxEmployees:75,maxLocations:10,maxManagers:15,storageMB:10000},
      features:{analytics:true,workforceIntelligence:true,advancedReports:true,notifications:true,nfc:true,gps:true,apiAccess:true},
      supportLevel:'priority',
      trialDays:14,
    },
    enterprise:{
      id:'enterprise',label:'Enterprise',
      priceMonthly:null,priceYearly:null, // custom pricing — "Contact Sales", matches index.html's existing pricing page
      limits:{maxEmployees:Infinity,maxLocations:Infinity,maxManagers:Infinity,storageMB:Infinity},
      features:{analytics:true,workforceIntelligence:true,advancedReports:true,notifications:true,nfc:true,gps:true,apiAccess:true},
      supportLevel:'dedicated',
      trialDays:30,
    },
  };
  function getPlan(planId){return PLANS[planId]||PLANS.starter;}
  function listPlans(){return Object.values(PLANS);}

  // ══════════════════════════════════════════════════════════════
  // LIFECYCLE STATE MACHINE
  // trial → active → past_due → suspended → cancelled → archived
  // ══════════════════════════════════════════════════════════════
  const LIFECYCLE_STATES=['trial','active','past_due','suspended','cancelled','archived'];
  const VALID_TRANSITIONS={
    trial:['active','cancelled'],
    active:['past_due','cancelled'],
    past_due:['active','suspended'],
    suspended:['active','cancelled'],
    cancelled:['archived','active'], // reactivation allowed from cancelled, per Module 8's "Reactivate" requirement
    archived:[], // terminal
  };
  function canTransition(from,to){return(VALID_TRANSITIONS[from]||[]).includes(to);}

  // What the application should DO at each state — read by the guard
  // that gates app.html/employee.html/organization.html access (see
  // subscriptionGuard.js's integration note in billing.md).
  function accessLevelFor(state){
    switch(state){
      case'trial':case'active':return'full';
      case'past_due':return'full_with_warning'; // grace period — don't lock out over a failed card yet
      case'suspended':return'read_only';
      case'cancelled':return'read_only';
      case'archived':return'blocked';
      default:return'blocked';
    }
  }

  function getSubscription(companyId){
    return(_get(SK.SUBSCRIPTIONS)||[]).find(s=>s.companyId===companyId)||null;
  }
  function saveSubscription(companyId,data){
    const subs=_get(SK.SUBSCRIPTIONS)||[];
    const ix=subs.findIndex(s=>s.companyId===companyId);
    const rec={id:ix>-1?subs[ix].id:_uid(),companyId,...data,updatedAt:new Date().toISOString()};
    if(ix>-1)subs[ix]=rec;else subs.push(rec);
    _set(SK.SUBSCRIPTIONS,subs);
    return rec;
  }
  function transitionState(companyId,newState,reason){
    const sub=getSubscription(companyId);
    if(!sub)throw new Error('No subscription found for company '+companyId);
    if(!canTransition(sub.state,newState)){
      throw new Error(`Invalid lifecycle transition: ${sub.state} → ${newState}`);
    }
    return saveSubscription(companyId,{...sub,state:newState,stateChangedAt:new Date().toISOString(),stateChangeReason:reason||null});
  }

  function startTrial(companyId,planId='starter'){
    const plan=getPlan(planId);
    const trialEndsAt=new Date(Date.now()+plan.trialDays*86400000).toISOString();
    const sub=saveSubscription(companyId,{
      planId,state:'trial',billingCycle:'monthly',trialEndsAt,
      createdAt:new Date().toISOString(),
    });
    const history=_get(SK.TRIAL_HISTORY)||[];
    history.push({id:_uid('th'),companyId,planId,startedAt:new Date().toISOString(),trialEndsAt});
    _set(SK.TRIAL_HISTORY,history);
    return sub;
  }

  function isTrialExpired(companyId){
    const sub=getSubscription(companyId);
    if(!sub||sub.state!=='trial')return false;
    return new Date(sub.trialEndsAt).getTime()<Date.now();
  }
  function trialDaysRemaining(companyId){
    const sub=getSubscription(companyId);
    if(!sub||sub.state!=='trial')return 0;
    return Math.max(0,Math.ceil((new Date(sub.trialEndsAt).getTime()-Date.now())/86400000));
  }

  // ══════════════════════════════════════════════════════════════
  // USAGE TRACKING & PLAN LIMIT ENFORCEMENT
  // ══════════════════════════════════════════════════════════════
  function computeUsage(companyId){
    const members=(JSON.parse(localStorage.getItem('st3_members')||'[]')).filter(m=>m.companyId===companyId&&m.status==='active');
    const locations=(JSON.parse(localStorage.getItem('st3_locations')||'[]')).filter(l=>l.companyId===companyId);
    const managerRoles=['company_owner','hr_administrator','regional_manager','store_manager'];
    const usage={
      employeeCount:members.length,
      locationCount:locations.length,
      managerCount:members.filter(m=>managerRoles.includes(m.orgRole)).length,
      storageUsedMB:0, // no file storage feature exists yet (see known-limitations.md) — always 0, honestly
      computedAt:new Date().toISOString(),
    };
    const usageLog=_get(SK.USAGE)||[];
    const filtered=usageLog.filter(u=>!(u.companyId===companyId&&u.computedAt.startsWith(new Date().toISOString().slice(0,10))));
    filtered.push({id:_uid('use'),companyId,...usage});
    _set(SK.USAGE,filtered.slice(-500));
    return usage;
  }

  function checkLimit(companyId,limitKey){
    const sub=getSubscription(companyId);
    const plan=getPlan(sub?.planId||'starter');
    const usage=computeUsage(companyId);
    const usageKeyMap={maxEmployees:'employeeCount',maxLocations:'locationCount',maxManagers:'managerCount'};
    const usageKey=usageKeyMap[limitKey];
    const limit=plan.limits[limitKey];
    const current=usage[usageKey]||0;
    return{
      allowed:current<limit,
      current,limit,
      remaining:limit===Infinity?Infinity:Math.max(0,limit-current),
      atLimit:current>=limit,
    };
  }
  function hasFeature(companyId,featureKey){
    const sub=getSubscription(companyId);
    const plan=getPlan(sub?.planId||'starter');
    return!!plan.features[featureKey];
  }

  return{
    PLANS,getPlan,listPlans,LIFECYCLE_STATES,canTransition,accessLevelFor,
    getSubscription,saveSubscription,transitionState,
    startTrial,isTrialExpired,trialDaysRemaining,
    computeUsage,checkLimit,hasFeature,
    SK,
  };
})();
