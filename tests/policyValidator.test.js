const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBrowserScript}=require('./setup.js');
loadBrowserScript('policyValidator.js',['PolicyValidator']);
const PV=global.PolicyValidator;

test('validate: blocks overtime threshold higher than max daily hours', ()=>{
  const result=PV.validate({workingHours:{maxDailyHours:8},overtime:{dailyThresholdHours:10}});
  assert.equal(result.valid,false);
  assert.ok(result.errors.some(e=>e.field==='overtime.dailyThresholdHours'));
});

test('validate: allows a sane overtime configuration', ()=>{
  const result=PV.validate({workingHours:{maxDailyHours:12},overtime:{dailyThresholdHours:8}});
  assert.equal(result.errors.length,0);
});

test('validate: blocks min break exceeding max break', ()=>{
  const result=PV.validate({breaks:{minBreakMinutes:60,maxBreakMinutes:30}});
  assert.equal(result.valid,false);
});

test('validate: warns (does not block) on a very small geofence radius', ()=>{
  const result=PV.validate({gps:{geofenceRadiusMeters:10}});
  assert.equal(result.valid,true,'warnings do not block saving');
  assert.ok(result.warnings.some(w=>w.field==='gps.geofenceRadiusMeters'));
});

test('validate: blocks negative grace periods', ()=>{
  const result=PV.validate({workingHours:{gracePeriodAfterMin:-5}});
  assert.equal(result.valid,false);
});

test('validate: empty policy object produces no issues', ()=>{
  const result=PV.validate({});
  assert.equal(result.valid,true);
  assert.equal(result.issues.length,0);
});
