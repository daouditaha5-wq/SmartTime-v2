const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBrowserScript}=require('./setup.js');
loadBrowserScript('geofenceService.js',['GeofenceService']);
const GS=global.GeofenceService;

test('haversineMeters: distance between identical points is zero', ()=>{
  assert.equal(GS.haversineMeters(45.42,-75.69,45.42,-75.69),0);
});

test('haversineMeters: known real-world distance is approximately correct', ()=>{
  // Ottawa Parliament Hill to Montreal Notre-Dame Basilica: ~166km
  const dist=GS.haversineMeters(45.4235,-75.7003,45.5045,-73.5563);
  assert.ok(dist>160000&&dist<172000,`expected ~166km, got ${(dist/1000).toFixed(1)}km`);
});

test('saveGeofence + listGeofences: round-trips correctly', ()=>{
  GS.saveGeofence('co_test','loc_test',{lat:45.42,lng:-75.69,radiusMeters:200,label:'Test'});
  const fences=GS.listGeofences('co_test','loc_test');
  assert.equal(fences.length,1);
  assert.equal(fences[0].radiusMeters,200);
});

test('validatePunchLocation: within radius is valid', ()=>{
  GS.saveGeofence('co_test2','loc_test2',{lat:45.42,lng:-75.69,radiusMeters:500});
  const result=GS.validatePunchLocation('co_test2','loc_test2',{lat:45.4205,lng:-75.6905,accuracyMeters:10});
  assert.equal(result.valid,true);
});

test('validatePunchLocation: far outside radius is invalid', ()=>{
  GS.saveGeofence('co_test3','loc_test3',{lat:45.42,lng:-75.69,radiusMeters:100});
  const result=GS.validatePunchLocation('co_test3','loc_test3',{lat:45.50,lng:-73.55,accuracyMeters:10});
  assert.equal(result.valid,false);
  assert.equal(result.reason,'outside_geofence');
});

test('validatePunchLocation: no geofence configured does not block', ()=>{
  const result=GS.validatePunchLocation('co_test_empty','loc_test_empty',{lat:1,lng:1,accuracyMeters:10});
  assert.equal(result.valid,true);
  assert.equal(result.reason,'no_geofence_configured');
});
