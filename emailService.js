/* ══════════════════════════════════════════════════════════════════
   SmartTime — emailService.js
   ══════════════════════════════════════════════════════════════════
   Real, complete HTML email templates for every workflow email this
   module requires. Sending itself is queued (email_queue table) rather
   than dispatched directly — SmartTime has no SMTP/email provider
   connected in this environment, the same honest limitation documented
   for every notification channel since the Notification module. The
   templates themselves are genuinely finished, production-quality HTML
   — connecting a real provider (Resend, Postmark, SendGrid — any of
   them accept raw HTML) means wiring one function, not writing new
   templates.
   ══════════════════════════════════════════════════════════════════ */

const EmailSvc=(function(){

  function _get(k){try{const r=localStorage.getItem(k);return r?JSON.parse(r):null;}catch{return null;}}
  function _set(k,v){localStorage.setItem(k,JSON.stringify(v));emailSbSync(k,v);}
  function _uid(p='eml'){return `${p}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;}
  const QUEUE_KEY='st7_email_queue';

  // Uses the centralized SupabaseConfig (supabase-config.js) rather than its own init block.
  const emailSbClient=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getClient():null;
  const emailSbEnabled=!!emailSbClient;
  async function emailSbSync(key,rows){
    if(!emailSbEnabled||key!==QUEUE_KEY)return;
    try{await emailSbClient.from('email_queue').upsert(rows);}
    catch(e){console.warn('[EmailSvc] Supabase sync failed',e);}
  }

  // ══════════════════════════════════════════════════════════════
  // SHARED LAYOUT — every template wraps its content in this shell so
  // all 10 emails are visually consistent with each other and with
  // SmartTime's own light/blue design language.
  // ══════════════════════════════════════════════════════════════
  function _layout({preheader,heading,body,ctaLabel,ctaUrl,footerNote}){
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width"/></head>
<body style="margin:0;padding:0;background:#F8FAFC;font-family:Arial,Helvetica,sans-serif;">
<span style="display:none;font-size:1px;color:#F8FAFC;">${preheader||''}</span>
<table role="presentation" width="100%" style="background:#F8FAFC;padding:32px 0;">
<tr><td align="center">
<table role="presentation" width="480" style="background:#FFFFFF;border-radius:14px;overflow:hidden;border:1px solid #E2E8F0;">
<tr><td style="background:#2563EB;padding:24px 32px;">
  <span style="color:#FFFFFF;font-size:18px;font-weight:800;letter-spacing:-.3px;">SmartTime</span>
</td></tr>
<tr><td style="padding:32px;">
  <h1 style="margin:0 0 16px;font-size:20px;color:#0F172A;">${heading}</h1>
  <div style="font-size:14px;line-height:1.6;color:#334155;">${body}</div>
  ${ctaUrl?`<table role="presentation" style="margin-top:24px;"><tr><td style="border-radius:8px;background:#2563EB;">
    <a href="${ctaUrl}" style="display:inline-block;padding:12px 24px;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;">${ctaLabel}</a>
  </td></tr></table>`:''}
</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid #F1F5F9;">
  <p style="margin:0;font-size:12px;color:#94A3B8;line-height:1.6;">${footerNote||'SmartTime — Workforce Management · smarttime.ca'}</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
  }
  function esc(s){const d=document.createElement('div');d.textContent=s??'';return d.innerHTML;}

  // ══════════════════════════════════════════════════════════════
  // TEMPLATES — one function per email, each returning {subject, html}
  // ══════════════════════════════════════════════════════════════
  const TEMPLATES={
    welcome:({firstName,companyName})=>({
      subject:`Welcome to SmartTime, ${firstName}!`,
      html:_layout({
        preheader:'Your SmartTime workspace is ready.',
        heading:`Welcome to SmartTime, ${esc(firstName)} 👋`,
        body:`Your company workspace <b>${esc(companyName)}</b> is ready. You can now set up locations, invite your team, and start scheduling.`,
        ctaLabel:'Open Dashboard →',ctaUrl:'{{APP_URL}}/app.html',
      }),
    }),
    emailVerification:({verifyUrl})=>({
      subject:'Verify your email address',
      html:_layout({
        preheader:'One click to verify your SmartTime account.',
        heading:'Verify your email',
        body:`Click below to verify your email address and activate your SmartTime account. This link expires in 24 hours.`,
        ctaLabel:'Verify Email →',ctaUrl:verifyUrl,
      }),
    }),
    managerInvitation:({inviterName,companyName,acceptUrl,expiresInDays})=>({
      subject:`${inviterName} invited you to manage ${companyName} on SmartTime`,
      html:_layout({
        preheader:`You've been invited as a manager at ${companyName}.`,
        heading:`You're invited to SmartTime`,
        body:`<b>${esc(inviterName)}</b> has invited you to join <b>${esc(companyName)}</b> as a manager. Accept the invitation to set your password and access the Manager Dashboard.<br/><br/>This invitation expires in ${expiresInDays} days.`,
        ctaLabel:'Accept Invitation →',ctaUrl:acceptUrl,
      }),
    }),
    employeeInvitation:({inviterName,companyName,role,location,acceptUrl,expiresInDays})=>({
      subject:`You're invited to join ${companyName} on SmartTime`,
      html:_layout({
        preheader:`Join ${companyName} on SmartTime.`,
        heading:`You're invited to join ${esc(companyName)}`,
        body:`<b>${esc(inviterName)}</b> has invited you to join as ${esc(role)}${location?` at ${esc(location)}`:''}. Once you activate your account, you'll be able to see your schedule, clock in/out, and manage time-off requests from your phone.<br/><br/>This invitation expires in ${expiresInDays} days.`,
        ctaLabel:'Activate My Account →',ctaUrl:acceptUrl,
      }),
    }),
    passwordReset:({resetUrl})=>({
      subject:'Reset your SmartTime password',
      html:_layout({
        preheader:'Reset your password.',
        heading:'Reset your password',
        body:`We received a request to reset your SmartTime password. If you didn't request this, you can safely ignore this email — your password won't change.`,
        ctaLabel:'Reset Password →',ctaUrl:resetUrl,
        footerNote:'This link expires in 1 hour. SmartTime — Workforce Management · smarttime.ca',
      }),
    }),
    paymentReceipt:({amount,currency,invoiceUrl,planLabel})=>({
      subject:`Receipt for your SmartTime payment — $${amount.toFixed(2)} ${(currency||'CAD').toUpperCase()}`,
      html:_layout({
        preheader:'Your payment receipt.',
        heading:'Payment received ✓',
        body:`We've received your payment of <b>$${amount.toFixed(2)} ${(currency||'CAD').toUpperCase()}</b>${planLabel?` for your ${esc(planLabel)} plan`:''}. Your receipt is attached below.`,
        ctaLabel:'View Receipt →',ctaUrl:invoiceUrl,
      }),
    }),
    invoiceReady:({invoiceUrl,amount,dueDate})=>({
      subject:`Your SmartTime invoice is ready — due ${dueDate}`,
      html:_layout({
        preheader:'A new invoice is available.',
        heading:'New invoice available',
        body:`Your invoice for <b>$${amount.toFixed(2)}</b> is ready. Payment is due ${esc(dueDate)}.`,
        ctaLabel:'View Invoice →',ctaUrl:invoiceUrl,
      }),
    }),
    subscriptionRenewal:({planLabel,renewsOn,amount})=>({
      subject:`Your ${planLabel} plan renews on ${renewsOn}`,
      html:_layout({
        preheader:'Upcoming renewal notice.',
        heading:'Your plan renews soon',
        body:`Your <b>${esc(planLabel)}</b> plan will renew on <b>${esc(renewsOn)}</b> for $${amount.toFixed(2)}. No action is needed if you'd like to continue — this is just a heads up.`,
        ctaLabel:'Manage Billing →',ctaUrl:'{{APP_URL}}/billing.html',
      }),
    }),
    subscriptionCancelled:({companyName,accessUntil})=>({
      subject:'Your SmartTime subscription has been cancelled',
      html:_layout({
        preheader:'Subscription cancelled.',
        heading:'Subscription cancelled',
        body:`Your subscription for <b>${esc(companyName)}</b> has been cancelled. You'll continue to have access until <b>${esc(accessUntil)}</b>. You can reactivate anytime before then with no data loss.`,
        ctaLabel:'Reactivate →',ctaUrl:'{{APP_URL}}/billing.html',
      }),
    }),
    trialEnding:({daysRemaining,planLabel})=>({
      subject:`Your SmartTime trial ends in ${daysRemaining} day${daysRemaining===1?'':'s'}`,
      html:_layout({
        preheader:'Your trial is ending soon.',
        heading:`${daysRemaining} day${daysRemaining===1?'':'s'} left in your trial`,
        body:`Your SmartTime trial ends in ${daysRemaining} day${daysRemaining===1?'':'s'}. Add a payment method to keep using ${esc(planLabel)} without interruption.`,
        ctaLabel:'Add Payment Method →',ctaUrl:'{{APP_URL}}/billing.html',
      }),
    }),
  };

  function render(templateName,payload){
    const fn=TEMPLATES[templateName];
    if(!fn)throw new Error('Unknown email template: '+templateName);
    return fn(payload);
  }

  // ── QUEUE (real data, dormant send — see header note) ─────────────
  function queue(templateName,toEmail,payload){
    const{subject,html}=render(templateName,payload);
    const q=_get(QUEUE_KEY)||[];
    const entry={id:_uid(),template:templateName,toEmail,subject,html,payload,status:'queued',createdAt:new Date().toISOString()};
    q.push(entry);
    _set(QUEUE_KEY,q.slice(-1000));
    return entry;
  }
  function listQueue(status){
    const q=_get(QUEUE_KEY)||[];
    return status?q.filter(e=>e.status===status):q;
  }

  return{TEMPLATES,render,queue,listQueue};
})();
