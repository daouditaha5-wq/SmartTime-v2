// SmartTime — Supabase Edge Function: stripe-webhook
// ══════════════════════════════════════════════════════════════════
// Receives Stripe's server-to-server webhook events and is the ONLY
// place subscription state is allowed to change based on a payment
// event — the client never writes `subscriptions.state` directly for
// anything payment-related, exactly the same "never trust the client"
// principle as every RLS policy in this project.
//
// Deploy: supabase functions deploy stripe-webhook --no-verify-jwt
//   (webhooks come from Stripe, not an authenticated SmartTime user —
//   signature verification below replaces JWT auth for this endpoint)
// Register in Stripe Dashboard: Developers → Webhooks →
//   https://YOUR_PROJECT.supabase.co/functions/v1/stripe-webhook
// Events to enable: checkout.session.completed, customer.subscription.updated,
//   customer.subscription.deleted, invoice.paid, invoice.payment_failed

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2023-10-16",
  httpClient: Stripe.createFetchHttpClient(),
});
const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;

// Service-role client — this function runs entirely server-side with
// no end-user session, so it needs elevated access to write
// subscription state on the caller's behalf. This is the ONE
// legitimate place in the whole SmartTime codebase the service_role
// key is used — never in a client-shipped file (see security.md §4.2).
const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// Maps a Stripe subscription status to SmartTime's own lifecycle
// states (subscriptionService.js's LIFECYCLE_STATES) — Stripe's
// vocabulary and SmartTime's are deliberately kept separate so a
// future non-Stripe payment provider wouldn't require renaming
// SmartTime's own state machine.
function mapStripeStatus(stripeStatus: string): string {
  const map: Record<string, string> = {
    trialing: "trial", active: "active", past_due: "past_due",
    unpaid: "suspended", canceled: "cancelled", incomplete_expired: "cancelled",
  };
  return map[stripeStatus] ?? "past_due";
}

serve(async (req) => {
  const signature = req.headers.get("stripe-signature");
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature!, webhookSecret);
  } catch (err) {
    console.error("Webhook signature verification failed:", err.message);
    return new Response(JSON.stringify({ error: "Invalid signature" }), { status: 400 });
  }

  // Log every event for audit purposes before processing — see
  // billing_events table in database.md. This happens even if the
  // specific event type below isn't handled, so nothing is silently lost.
  await supabase.from("billing_events").insert({
    id: event.id, event_type: event.type, payload: event.data.object, received_at: new Date().toISOString(),
  });

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const companyId = session.subscription_data?.metadata?.company_id
          ?? (await stripe.subscriptions.retrieve(session.subscription as string)).metadata.company_id;
        const planId = (await stripe.subscriptions.retrieve(session.subscription as string)).metadata.plan_id;
        await supabase.from("subscriptions").upsert({
          company_id: companyId, plan_id: planId, state: "active",
          stripe_subscription_id: session.subscription, stripe_customer_id: session.customer,
          updated_at: new Date().toISOString(),
        }, { onConflict: "company_id" });
        break;
      }
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        await supabase.from("subscriptions").update({
          state: mapStripeStatus(sub.status),
          plan_id: sub.metadata.plan_id,
          current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        }).eq("stripe_subscription_id", sub.id);
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        await supabase.from("subscriptions").update({
          state: "cancelled", updated_at: new Date().toISOString(),
        }).eq("stripe_subscription_id", sub.id);
        break;
      }
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        await supabase.from("invoices").insert({
          id: invoice.id, stripe_customer_id: invoice.customer, amount_paid: invoice.amount_paid / 100,
          currency: invoice.currency, status: "paid", invoice_pdf_url: invoice.invoice_pdf,
          period_start: new Date(invoice.period_start * 1000).toISOString(),
          period_end: new Date(invoice.period_end * 1000).toISOString(),
        });
        // Queue a real receipt email — see emailService.js's paymentReceipt template.
        await supabase.from("email_queue").insert({
          template: "payment_receipt", to_email: invoice.customer_email,
          payload: { amount: invoice.amount_paid / 100, currency: invoice.currency, invoiceUrl: invoice.invoice_pdf },
          status: "queued", created_at: new Date().toISOString(),
        });
        break;
      }
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        await supabase.from("subscriptions").update({
          state: "past_due", updated_at: new Date().toISOString(),
        }).eq("stripe_customer_id", invoice.customer);
        await supabase.from("email_queue").insert({
          template: "payment_failed", to_email: invoice.customer_email,
          payload: { amount: invoice.amount_due / 100, currency: invoice.currency },
          status: "queued", created_at: new Date().toISOString(),
        });
        break;
      }
      default:
        // Intentionally not an error — Stripe sends many event types
        // this integration doesn't need to act on. Already logged above.
        break;
    }
  } catch (err) {
    console.error(`Error processing ${event.type}:`, err);
    return new Response(JSON.stringify({ error: "Processing failed", received: true }), { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), { status: 200 });
});
