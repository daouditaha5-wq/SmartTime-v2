const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBrowserScript,resetStorage}=require('./setup.js');
loadBrowserScript('sessionManager.js',['SessionManager']);
const SM=global.SessionManager;

test('establishSession: writes the exact st_session/st_user shape every existing page depends on', async ()=>{
  resetStorage();
  const fakeSupabaseSession={access_token:'tok_abc',user:{id:'uid_1',email:'jane@acme.com'}};
  const fakeProfile={full_name:'Jane Smith'};
  const fakeMember={orgRole:'company_owner',companyName:'Acme Co'};
  await SM.establishSession(fakeSupabaseSession,fakeProfile,fakeMember,false);

  const session=SM.getSession();
  assert.ok(session.token);
  assert.equal(session.role,'admin','company_owner should map to legacy admin role');
  assert.ok(session.expiresAt>Date.now());

  const user=SM.getUser();
  assert.equal(user.name,'Jane Smith');
  assert.equal(user.firstName,'Jane');
  assert.equal(user.lastName,'Smith');
  assert.equal(user.email,'jane@acme.com');
  assert.equal(user.company,'Acme Co');
});

test('establishSession: remember-me extends expiry to ~30 days vs ~8 hours', async ()=>{
  resetStorage();
  const session={access_token:'t',user:{id:'u',email:'a@b.com'}};
  await SM.establishSession(session,null,null,false);
  const shortExpiry=SM.getSession().expiresAt;
  resetStorage();
  await SM.establishSession(session,null,null,true);
  const longExpiry=SM.getSession().expiresAt;
  assert.ok(longExpiry-Date.now()>shortExpiry-Date.now(),'remember-me session should last longer');
});

test('isAuthenticated: false when no session exists', ()=>{
  resetStorage();
  assert.equal(SM.isAuthenticated(),false);
});

test('isAuthenticated: false when session is expired', async ()=>{
  resetStorage();
  await SM.establishSession({access_token:'t',user:{id:'u',email:'a@b.com'}},null,null,false);
  const s=SM.getSession();
  s.expiresAt=Date.now()-1000; // force expiry
  global.localStorage.setItem('st_session',JSON.stringify(s));
  assert.equal(SM.isAuthenticated(),false);
});

test('isAuthenticated: true for a freshly-established session', async ()=>{
  resetStorage();
  await SM.establishSession({access_token:'t',user:{id:'u',email:'a@b.com'}},null,null,false);
  assert.equal(SM.isAuthenticated(),true);
});

test('clearSession: removes both keys', async ()=>{
  resetStorage();
  await SM.establishSession({access_token:'t',user:{id:'u',email:'a@b.com'}},null,null,false);
  SM.clearSession();
  assert.equal(SM.getSession(),null);
  assert.equal(SM.getUser(),null);
});

test('legacy role mapping: unrecognized org role defaults to employee (fail to least privilege)', async ()=>{
  resetStorage();
  await SM.establishSession({access_token:'t',user:{id:'u',email:'a@b.com'}},null,{orgRole:'made_up_role'},false);
  assert.equal(SM.getSession().role,'employee');
});
