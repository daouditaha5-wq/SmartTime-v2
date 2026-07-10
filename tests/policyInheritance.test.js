const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBrowserScript}=require('./setup.js');
loadBrowserScript('policyInheritance.js',['PolicyInheritance']);
const PI=global.PolicyInheritance;

test('deepMerge: override wins for scalar fields', ()=>{
  const result=PI.deepMerge({a:1,b:2},{b:99});
  assert.equal(result.a,1);
  assert.equal(result.b,99);
});

test('deepMerge: nested objects merge field-by-field, not wholesale replace', ()=>{
  const base={overtime:{dailyThresholdHours:8,weeklyThresholdHours:40}};
  const result=PI.deepMerge(base,{overtime:{dailyThresholdHours:9}});
  assert.equal(result.overtime.dailyThresholdHours,9,'override field wins');
  assert.equal(result.overtime.weeklyThresholdHours,40,'sibling field survives from base');
});

test('deepMerge: arrays are replaced wholesale, not concatenated', ()=>{
  const result=PI.deepMerge({tags:['a','b']},{tags:['x']});
  assert.deepEqual(result.tags,['x']);
});

test('deepMerge: never mutates input objects', ()=>{
  const base={a:{b:1}};
  const baseCopy=JSON.parse(JSON.stringify(base));
  PI.deepMerge(base,{a:{b:2}});
  assert.deepEqual(base,baseCopy);
});

test('resolve: 4-level cascade — later levels override earlier ones per-field', ()=>{
  const levels={
    platform:{overtime:{dailyThresholdHours:8},breaks:{minBreakMinutes:5}},
    company:{overtime:{dailyThresholdHours:9}},
    location:{breaks:{minBreakMinutes:10}},
    employee:null,
  };
  const {value}=PI.resolve(levels);
  assert.equal(value.overtime.dailyThresholdHours,9);
  assert.equal(value.breaks.minBreakMinutes,10);
});

test('resolve: sources map attributes each field to the level that set it', ()=>{
  const {sources}=PI.resolve({platform:{a:1,b:2},company:{b:3},location:null,employee:{a:99}});
  assert.equal(sources.a,'employee');
  assert.equal(sources.b,'company');
});

test('getPath: reads a dotted path, returns undefined for missing paths', ()=>{
  const obj={overtime:{dailyThresholdHours:8}};
  assert.equal(PI.getPath(obj,'overtime.dailyThresholdHours'),8);
  assert.equal(PI.getPath(obj,'totally.missing.branch'),undefined);
});
