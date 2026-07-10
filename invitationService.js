/* ══════════════════════════════════════════════════════════════════
   SmartTime — invitationService.js
   ══════════════════════════════════════════════════════════════════
   Reads/writes the SAME st3_invites data organization.html's existing
   invite wizard already owns — this file does NOT introduce a second
   invitation table or data shape. It exists because organization.html
   itself is only reachable by the legacy 'admin' role
   (PermissionSvc.canAccessPage), which means a Manager-tier user
   currently has no way to invite an employee at all — app.html's
   Employee Management page only supports direct-create, no invite
   flow. This service is what lets a small "Invite Employee" action get
   added to app.html without duplicating organization.html's wizard
   logic or touching its code.

   Email sending uses emailService.js's real templates, queued the same
   way every other email in this project is (see emailService.js
   header note).
   ══════════════════════════════════════════════════════════════════ */

const InvitationSvc=(function(){

  function _get(k){try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));invSbSync(k,v);}
  function _uid(p='inv'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}
  const INVITES_KEY='st3_invites'; // the SAME key organization.html already uses — not a new table

  // Uses the centralized SupabaseConfig (supabase-config.js) rather than its own init block.
  const invSbClient=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getClient():null;
  const invSbEnabled=!!invSbClient;
  async function invSbSync(key,rows){
    if(!invSbEnabled||key!==INVITES_KEY)return;
    try{await invSbClient.from('invitations').upsert(rows);}
    catch(e){console.warn('[InvitationSvc] Supabase sync failed',e);}
  }

  function listInvites(companyId){
    return(_get(INVITES_KEY)||[]).filter(i=>i.companyId===companyId);
  }
  function listPending(companyId){
    return listInvites(companyId).filter(i=>i.status==='pending'&&daysUntil(i.expiresAt)>=0);
  }
  function daysUntil(iso){return Math.ceil((new Date(iso).getTime()-Date.now())/86400000);}

  // The core action app.html's new "Invite Employee" button calls.
  // Same shape organization.html's sendInvite() already writes —
  // either UI can list/resend/cancel an invite the other one created.
  function createInvite({companyId,email,orgRole,locationId,inviterName,companyName}){
    const existing=listInvites(companyId).find(i=>i.email.toLowerCase()===email.toLowerCase()&&i.status==='pending');
    if(existing)return{error:'This person already has a pending invitation.'};
    const in5=new Date();in5.setDate(in5.getDate()+5);
    const invite={id:_uid(),companyId,email,orgRole,locationId:locationId||null,status:'pending',sentAt:new Date().toISOString(),expiresAt:in5.toISOString()};
    const all=_get(INVITES_KEY)||[];
    all.push(invite);
    _set(INVITES_KEY,all);

    if(typeof EmailSvc!=='undefined'){
      const isManagerRole=['company_owner','hr_administrator','regional_manager','store_manager'].includes(orgRole);
      EmailSvc.queue(isManagerRole?'managerInvitation':'employeeInvitation',email,{
        inviterName:inviterName||'Your manager',companyName:companyName||'your company',
        role:orgRole,acceptUrl:`{{APP_URL}}/login.html?invite=${invite.id}`,expiresInDays:5,
      });
    }
    return{invite};
  }

  function resend(inviteId){
    const all=_get(INVITES_KEY)||[];
    const ix=all.findIndex(i=>i.id===inviteId);
    if(ix===-1)return{error:'Invitation not found.'};
    const in5=new Date();in5.setDate(in5.getDate()+5);
    all[ix]={...all[ix],sentAt:new Date().toISOString(),expiresAt:in5.toISOString()};
    _set(INVITES_KEY,all);
    return{invite:all[ix]};
  }
  function cancel(inviteId){
    const all=_get(INVITES_KEY)||[];
    const ix=all.findIndex(i=>i.id===inviteId);
    if(ix===-1)return{error:'Invitation not found.'};
    all[ix]={...all[ix],status:'cancelled'};
    _set(INVITES_KEY,all);
    return{success:true};
  }

  return{listInvites,listPending,createInvite,resend,cancel,daysUntil};
})();
