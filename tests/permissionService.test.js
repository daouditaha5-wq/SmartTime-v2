const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBrowserScript}=require('./setup.js');
loadBrowserScript('permissionService.js',['PermissionSvc']);
const PS=global.PermissionSvc;

test('simplifiedRole: maps all 7 org roles onto the 5-role model with no gaps', ()=>{
  const orgRoles=['platform_super_admin','company_owner','hr_administrator','regional_manager','store_manager','supervisor','employee'];
  orgRoles.forEach(r=>{
    const simplified=PS.simplifiedRole(r);
    assert.ok(['Platform Admin','Company Owner','Manager','Supervisor','Employee'].includes(simplified),`${r} should map to one of the 5 brief-specified roles, got ${simplified}`);
  });
});

test('simplifiedRole: unknown role falls back to Employee (fail to least privilege)', ()=>{
  assert.equal(PS.simplifiedRole('totally_unknown_role'),'Employee');
});

test('landingPageFor: employee lands on employee.html, everyone else on app.html', ()=>{
  assert.equal(PS.landingPageFor('employee'),'employee.html');
  assert.equal(PS.landingPageFor('admin'),'app.html');
  assert.equal(PS.landingPageFor('manager'),'app.html');
});

test('canAccessPage: employee cannot access organization.html', ()=>{
  assert.equal(PS.canAccessPage('employee','organization.html'),false);
});

test('canAccessPage: admin can access every protected page', ()=>{
  assert.equal(PS.canAccessPage('admin','app.html'),true);
  assert.equal(PS.canAccessPage('admin','employee.html'),true);
  assert.equal(PS.canAccessPage('admin','organization.html'),true);
});

test('canAccessPage: manager can reach app.html and employee.html but not organization.html', ()=>{
  assert.equal(PS.canAccessPage('manager','app.html'),true);
  assert.equal(PS.canAccessPage('manager','employee.html'),true);
  assert.equal(PS.canAccessPage('manager','organization.html'),false);
});

test('can: company_owner and platform_super_admin always pass the bypass check (local-only mode, no Supabase)', async ()=>{
  assert.equal(await PS.can('company_owner','manage_roles','co_test'),true);
  assert.equal(await PS.can('platform_super_admin','anything_at_all','co_test'),true);
});

test('can: a non-owner role without Supabase configured fails closed (no silent allow)', async ()=>{
  assert.equal(await PS.can('employee','manage_roles','co_test'),false);
});
