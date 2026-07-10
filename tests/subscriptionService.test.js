const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBrowserScript,resetStorage}=require('./setup.js');
loadBrowserScript('subscriptionService.js',['SubscriptionSvc']);
const SS=global.SubscriptionSvc;

test('getPlan: returns starter as a safe fallback for an unknown plan id', ()=>{
  const plan=SS.getPlan('totally_made_up');
  assert.equal(plan.id,'starter');
});

test('listPlans: all 4 required plans exist', ()=>{
  const ids=SS.listPlans().map(p=>p.id);
  assert.deepEqual(ids.sort(),['business','enterprise','professional','starter']);
});

test('lifecycle: valid transitions are allowed', ()=>{
  assert.equal(SS.canTransition('trial','active'),true);
  assert.equal(SS.canTransition('active','past_due'),true);
  assert.equal(SS.canTransition('past_due','suspended'),true);
  assert.equal(SS.canTransition('cancelled','active'),true,'reactivation from cancelled must be allowed');
});

test('lifecycle: invalid transitions are rejected', ()=>{
  assert.equal(SS.canTransition('trial','suspended'),false,'cannot skip straight from trial to suspended');
  assert.equal(SS.canTransition('archived','active'),false,'archived is terminal');
});

test('accessLevelFor: past_due gets a grace period, not an immediate lockout', ()=>{
  assert.equal(SS.accessLevelFor('past_due'),'full_with_warning');
  assert.equal(SS.accessLevelFor('suspended'),'read_only');
  assert.equal(SS.accessLevelFor('archived'),'blocked');
  assert.equal(SS.accessLevelFor('active'),'full');
});

test('startTrial + transitionState: full lifecycle round trip', ()=>{
  resetStorage();
  const sub=SS.startTrial('co_test','starter');
  assert.equal(sub.state,'trial');
  const active=SS.transitionState('co_test','active');
  assert.equal(active.state,'active');
});

test('transitionState: throws on an invalid transition rather than silently allowing it', ()=>{
  resetStorage();
  SS.startTrial('co_test2','starter');
  assert.throws(()=>SS.transitionState('co_test2','suspended'));
});

test('trialDaysRemaining: counts down correctly, zero once expired', ()=>{
  resetStorage();
  SS.saveSubscription('co_test3',{planId:'starter',state:'trial',trialEndsAt:new Date(Date.now()+5*86400000).toISOString()});
  assert.ok(SS.trialDaysRemaining('co_test3')>=4&&SS.trialDaysRemaining('co_test3')<=5);
  SS.saveSubscription('co_test3',{planId:'starter',state:'trial',trialEndsAt:new Date(Date.now()-86400000).toISOString()});
  assert.equal(SS.trialDaysRemaining('co_test3'),0);
  assert.equal(SS.isTrialExpired('co_test3'),true);
});

test('hasFeature: starter plan does not include analytics, business plan does', ()=>{
  resetStorage();
  SS.saveSubscription('co_test4',{planId:'starter',state:'active'});
  assert.equal(SS.hasFeature('co_test4','analytics'),false);
  SS.saveSubscription('co_test4',{planId:'business',state:'active'});
  assert.equal(SS.hasFeature('co_test4','analytics'),true);
});

test('checkLimit: enterprise plan has Infinity limits, never "at limit"', ()=>{
  resetStorage();
  SS.saveSubscription('co_test5',{planId:'enterprise',state:'active'});
  const result=SS.checkLimit('co_test5','maxEmployees');
  assert.equal(result.allowed,true);
  assert.equal(result.remaining,Infinity);
});
