const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBrowserScript,resetStorage}=require('./setup.js');
loadBrowserScript('onboardingService.js',['OnboardingSvc']);
const OB=global.OnboardingSvc;

test('startOrResume: fresh company starts at step 0', ()=>{
  resetStorage();
  const state=OB.startOrResume('co_a');
  assert.equal(state.currentStepIndex,0);
});

test('startOrResume: same company id resumes existing progress instead of restarting', ()=>{
  resetStorage();
  OB.startOrResume('co_b');
  OB.goToStep(3);
  const resumed=OB.startOrResume('co_b');
  assert.equal(resumed.currentStepIndex,3,'resuming the same company should not reset progress');
});

test('startOrResume: a DIFFERENT company id starts a fresh wizard, not the old one', ()=>{
  resetStorage();
  OB.startOrResume('co_c');
  OB.goToStep(5);
  const fresh=OB.startOrResume('co_d');
  assert.equal(fresh.currentStepIndex,0);
});

test('saveStepData: autosave persists immediately, mergeable across multiple saves', ()=>{
  resetStorage();
  OB.startOrResume('co_e');
  OB.saveStepData('company',{companyName:'Acme'});
  OB.saveStepData('company',{legalName:'Acme Inc.'});
  const state=OB.getState();
  assert.equal(state.data.company.companyName,'Acme');
  assert.equal(state.data.company.legalName,'Acme Inc.');
});

test('progressPercent: 0 at first step, 100 at last step', ()=>{
  resetStorage();
  OB.startOrResume('co_f');
  assert.equal(OB.progressPercent(),0);
  OB.goToStep(OB.STEPS.length-1);
  assert.equal(OB.progressPercent(),100);
});

test('validateStep: company step requires a company name', ()=>{
  const errors=OB.validateStep('company',{});
  assert.ok(errors.length>0);
  const noErrors=OB.validateStep('company',{companyName:'Acme'});
  assert.equal(noErrors.length,0);
});

test('validateStep: plan step requires a plan selection', ()=>{
  assert.ok(OB.validateStep('plan',{}).length>0);
  assert.equal(OB.validateStep('plan',{planId:'starter'}).length,0);
});

test('validateStep: a step with no validator (e.g. branding) always passes', ()=>{
  assert.equal(OB.validateStep('branding',{}).length,0);
});

test('goToStep: clamps out-of-range indexes instead of erroring', ()=>{
  resetStorage();
  OB.startOrResume('co_g');
  OB.goToStep(-5);
  assert.equal(OB.getState().currentStepIndex,0);
  OB.goToStep(999);
  assert.equal(OB.getState().currentStepIndex,OB.STEPS.length-1);
});
