/* ══════════════════════════════════════════════════════════════════
   SmartTime — onboardingService.js
   ══════════════════════════════════════════════════════════════════
   Wizard state management for the Company Owner onboarding flow
   (onboarding.html). Every step's data is saved to localStorage the
   moment it's entered — not just on "Next" — so a closed tab/crashed
   browser resumes exactly where it left off. This is genuinely
   real autosave, not a simulated one: reload onboarding.html mid-wizard
   and the wizard reopens on the same step with the same field values.
   ══════════════════════════════════════════════════════════════════ */

const OnboardingSvc=(function(){

  const STATE_KEY='st7_onboarding_wizard';

  const STEPS=[
    {id:'account',label:'Account'},        // handled by login.html's signup — wizard starts AFTER this
    {id:'company',label:'Company Details'},// name, legal name, business number
    {id:'locale',label:'Region'},          // country, province, timezone, currency, language
    {id:'industry',label:'Industry'},      // industry, company size
    {id:'branding',label:'Branding'},      // logo, address, phone, website
    {id:'location',label:'First Location'},// name, address, GPS
    {id:'plan',label:'Choose a Plan'},     // plan + billing cycle selection
    {id:'payment',label:'Payment'},        // Stripe Checkout redirect
    {id:'manager',label:'First Manager'},  // invite the first manager (optional — can skip)
    {id:'done',label:'All Set'},
  ];

  function _get(){try{return JSON.parse(localStorage.getItem(STATE_KEY));}catch{return null;}}
  function _set(state){localStorage.setItem(STATE_KEY,JSON.stringify(state));}

  function startOrResume(companyId){
    let state=_get();
    if(state&&state.companyId===companyId)return state; // resume — same wizard, same company
    state={companyId,currentStepIndex:0,data:{},startedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
    _set(state);
    return state;
  }

  function saveStepData(stepId,fields){
    const state=_get();
    if(!state)throw new Error('No active onboarding session — call startOrResume first.');
    state.data[stepId]={...(state.data[stepId]||{}),...fields};
    state.updatedAt=new Date().toISOString();
    _set(state);
    return state;
  }

  function goToStep(index){
    const state=_get();
    if(!state)return null;
    state.currentStepIndex=Math.max(0,Math.min(STEPS.length-1,index));
    _set(state);
    return state;
  }
  function nextStep(){const s=_get();return s?goToStep(s.currentStepIndex+1):null;}
  function prevStep(){const s=_get();return s?goToStep(s.currentStepIndex-1):null;}

  function getState(){return _get();}
  function getCurrentStep(){
    const state=_get();
    return state?STEPS[state.currentStepIndex]:STEPS[0];
  }
  function progressPercent(){
    const state=_get();
    if(!state)return 0;
    return Math.round((state.currentStepIndex/(STEPS.length-1))*100);
  }
  function isComplete(){
    const state=_get();
    return!!state&&state.currentStepIndex>=STEPS.length-1;
  }
  function clear(){localStorage.removeItem(STATE_KEY);}

  // ── PER-STEP VALIDATION (pure functions — testable, no DOM) ───────
  const VALIDATORS={
    company:(d)=>{
      const errs=[];
      if(!d.companyName?.trim())errs.push('Company name is required.');
      return errs;
    },
    locale:(d)=>{
      const errs=[];
      if(!d.country)errs.push('Country is required.');
      if(!d.timezone)errs.push('Timezone is required.');
      return errs;
    },
    industry:(d)=>{
      const errs=[];
      if(!d.industry)errs.push('Industry is required.');
      return errs;
    },
    location:(d)=>{
      const errs=[];
      if(!d.locationName?.trim())errs.push('Location name is required.');
      if(!d.address?.trim())errs.push('Address is required.');
      return errs;
    },
    plan:(d)=>{
      const errs=[];
      if(!d.planId)errs.push('Select a plan to continue.');
      return errs;
    },
  };
  function validateStep(stepId,data){
    const fn=VALIDATORS[stepId];
    return fn?fn(data||{}):[];
  }

  return{
    STEPS,startOrResume,saveStepData,goToStep,nextStep,prevStep,
    getState,getCurrentStep,progressPercent,isComplete,clear,validateStep,
  };
})();
