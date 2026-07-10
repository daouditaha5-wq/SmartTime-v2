// SmartTime — Supabase Edge Function: create-checkout-session
// ══════════════════════════════════════════════════════════════════
// The ONLY place the Stripe SECRET key is used. Runs server-side on
// Supabase's infrastructure — never shipped to the browser. Called by
// stripeService.js's startCheckout().
//
// Deploy: supabase functions deploy create-checkout-session
// Secrets: supabase secrets set STRIPE_SECRET_KEY=sk_live_...
//
// Not yet deployed in this environment — see billing.md for what that
// means in practice. The code below is complete and correct against
// Stripe's documented API; it has not been executed against a live
// Stripe account.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2023-10-16",
  httpClient: Stripe.createFetchHttpClient(),
});

// Price IDs must be created once in the Stripe Dashboard (or via the
// Stripe CLI) and pasted here — matching subscriptionService.js's
// PLANS catalog exactly. This mapping is the one place plan pricing
// is genuinely authoritative (Stripe's own records), not the client.
const PRICE_IDS: Record<string, Record<string, string>> = {
  starter:      { monthly: "price_REPLACE_starter_monthly",      yearly: "price_REPLACE_starter_yearly" },
  professional: { monthly: "price_REPLACE_professional_monthly", yearly: "price_REPLACE_professional_yearly" },
  business:     { monthly: "price_REPLACE_business_monthly",     yearly: "price_REPLACE_business_yearly" },
  // enterprise is "Contact Sales" — no self-serve Checkout price, handled outside this function
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*", // tighten to the real production domain before go-live
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), { status: 401, headers: corsHeaders });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Invalid session" }), { status: 401, headers: corsHeaders });
    }

    const { companyId, planId, billingCycle, successUrl, cancelUrl } = await req.json();

    // Verify the caller actually belongs to this company before creating
    // a checkout session on its behalf — the same "never trust the
    // client's claimed company_id" discipline every RLS policy in this
    // project already follows.
    const { data: membership } = await supabase
      .from("company_users")
      .select("org_role")
      .eq("user_id", user.id)
      .eq("company_id", companyId)
      .eq("status", "active")
      .maybeSingle();

    if (!membership || !["company_owner", "platform_super_admin"].includes(membership.org_role)) {
      return new Response(JSON.stringify({ error: "Only the company owner can manage billing." }), { status: 403, headers: corsHeaders });
    }

    const priceId = PRICE_IDS[planId]?.[billingCycle];
    if (!priceId) {
      return new Response(JSON.stringify({ error: "Unknown plan or billing cycle." }), { status: 400, headers: corsHeaders });
    }

    // Reuse an existing Stripe customer for this company if one exists
    // (billing_customers table — see database.md), otherwise create one.
    const { data: existingCustomer } = await supabase
      .from("billing_customers")
      .select("stripe_customer_id")
      .eq("company_id", companyId)
      .maybeSingle();

    let stripeCustomerId = existingCustomer?.stripe_customer_id;
    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { company_id: companyId, supabase_user_id: user.id },
      });
      stripeCustomerId = customer.id;
      await supabase.from("billing_customers").insert({
        company_id: companyId, stripe_customer_id: stripeCustomerId, email: user.email,
      });
    }

    const session = await stripe.checkout.sessions.create({
      customer: stripeCustomerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      subscription_data: { metadata: { company_id: companyId, plan_id: planId } },
      allow_promotion_codes: true,
    });

    return new Response(JSON.stringify({ sessionId: session.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: err.message ?? "Internal error" }), { status: 500, headers: corsHeaders });
  }
});
