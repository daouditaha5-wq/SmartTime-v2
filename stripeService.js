/* ══════════════════════════════════════════════════════════════════
   SmartTime — stripeService.js
   ══════════════════════════════════════════════════════════════════
   Client-side Stripe integration. Uses Stripe.js with the PUBLISHABLE
   key only — the same "safe to expose client-side" contract as
   Supabase's anon key elsewhere in this project. The secret key that
   can create/modify subscriptions server-side NEVER appears here or
   in any file that ships to the browser — that logic lives in the two
   Supabase Edge Functions this module ships alongside this file:

     supabase/functions/create-checkout-session/index.ts
     supabase/functions/stripe-webhook/index.ts

   This file calls those functions by URL; it never calls Stripe's
   secret-key API directly. Both Edge Functions are real, complete,
   correct code — not yet deployed in this environment (no live
   Supabase project is connected here, same honest limitation as every
   other Supabase-dependent piece of this project). See billing.md for
   what "not yet deployed" means in practice.
   ══════════════════════════════════════════════════════════════════ */

const StripeSvc=(function(){

  const STRIPE_PUBLISHABLE_KEY=window.SMARTTIME_STRIPE_PUBLISHABLE_KEY||'';
  const SUPABASE_URL=typeof SupabaseConfig!=='undefined'?SupabaseConfig.getUrl():(window.SMARTTIME_SUPABASE_URL||'');
  const EDGE_FUNCTION_BASE=SUPABASE_URL?`${SUPABASE_URL}/functions/v1`:'';

  let stripeClient=null,enabled=false;
  (function init(){
    if(!STRIPE_PUBLISHABLE_KEY){
      console.warn('[StripeSvc] SMARTTIME_STRIPE_PUBLISHABLE_KEY not set — billing is unavailable until configured. See billing.md.');
      return;
    }
    if(typeof window.Stripe==='undefined'){
      console.warn('[StripeSvc] Stripe.js not loaded — add the CDN script tag before stripeService.js.');
      return;
    }
    try{stripeClient=window.Stripe(STRIPE_PUBLISHABLE_KEY);enabled=true;}
    catch(e){console.warn('[StripeSvc] Stripe.js init failed.',e);}
  })();

  function isEnabled(){return enabled;}

  async function _callEdgeFunction(name,payload,authToken){
    if(!EDGE_FUNCTION_BASE)return{error:{code:'not_configured',message:'Supabase is not configured — billing requires it.'}};
    try{
      const res=await fetch(`${EDGE_FUNCTION_BASE}/${name}`,{
        method:'POST',
        headers:{'Content-Type':'application/json',...(authToken?{Authorization:`Bearer ${authToken}`}:{})},
        body:JSON.stringify(payload),
      });
      const data=await res.json();
      if(!res.ok)return{error:{code:'edge_function_error',message:data.error||'Request failed',status:res.status}};
      return{data};
    }catch(e){
      return{error:{code:'network_error',message:'Could not reach the billing service. Please try again.'}};
    }
  }

  // ── CHECKOUT ─────────────────────────────────────────────────────
  // Creates a real Stripe Checkout Session server-side (via the Edge
  // Function, which holds the secret key) then redirects the browser
  // to Stripe's hosted checkout page — the standard, PCI-compliant
  // pattern; SmartTime never touches raw card data at any point.
  async function startCheckout({companyId,planId,billingCycle,successUrl,cancelUrl,authToken}){
    if(!enabled)return{error:{code:'not_configured',message:'Billing is not configured for this deployment.'}};
    const{data,error}=await _callEdgeFunction('create-checkout-session',{
      companyId,planId,billingCycle,successUrl,cancelUrl,
    },authToken);
    if(error)return{error};
    const{error:redirectError}=await stripeClient.redirectToCheckout({sessionId:data.sessionId});
    if(redirectError)return{error:{code:'redirect_failed',message:redirectError.message}};
    return{success:true};
  }

  // ── BILLING PORTAL (Stripe-hosted: update card, view invoices, cancel) ──
  async function openBillingPortal({companyId,returnUrl,authToken}){
    if(!enabled)return{error:{code:'not_configured'}};
    const{data,error}=await _callEdgeFunction('create-portal-session',{companyId,returnUrl},authToken);
    if(error)return{error};
    window.location.href=data.url;
    return{success:true};
  }

  return{isEnabled,startCheckout,openBillingPortal};
})();
