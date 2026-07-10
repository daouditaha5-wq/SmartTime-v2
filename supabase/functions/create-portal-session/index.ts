// SmartTime — Supabase Edge Function: create-portal-session
// Opens Stripe's hosted Billing Portal (update card, view invoices,
// cancel/reactivate) for the caller's company. Same auth/ownership
// verification pattern as create-checkout-session — see that file's
// header comment for deployment notes; identical status here.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2023-10-16",
  httpClient: Stripe.createFetchHttpClient(),
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Missing authorization" }), { status: 401, headers: corsHeaders });

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "Invalid session" }), { status: 401, headers: corsHeaders });

    const { companyId, returnUrl } = await req.json();

    const { data: membership } = await supabase
      .from("company_users").select("org_role")
      .eq("user_id", user.id).eq("company_id", companyId).eq("status", "active").maybeSingle();
    if (!membership || !["company_owner", "platform_super_admin"].includes(membership.org_role)) {
      return new Response(JSON.stringify({ error: "Only the company owner can manage billing." }), { status: 403, headers: corsHeaders });
    }

    const { data: customer } = await supabase
      .from("billing_customers").select("stripe_customer_id").eq("company_id", companyId).maybeSingle();
    if (!customer) return new Response(JSON.stringify({ error: "No billing record found for this company." }), { status: 404, headers: corsHeaders });

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customer.stripe_customer_id,
      return_url: returnUrl,
    });

    return new Response(JSON.stringify({ url: portalSession.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ error: err.message ?? "Internal error" }), { status: 500, headers: corsHeaders });
  }
});
