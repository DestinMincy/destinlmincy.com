import { NextRequest, NextResponse } from "next/server";

import { getStripe, handleStripeEvent } from "@/lib/billing/subscriptions";
import { recordIntegrationEvent } from "@/lib/integrations/events";

/**
 * Stripe webhook (Unit 18). Fails closed: without STRIPE_WEBHOOK_SECRET, or a
 * valid `Stripe-Signature` over the raw body, nothing is applied. A sync
 * failure answers 500 so Stripe retries the delivery.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const stripe = getStripe();
  if (!secret || !stripe) {
    return NextResponse.json({ error: "Stripe webhooks are not configured" }, { status: 503 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const rawBody = await request.text();
  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const result = await handleStripeEvent(stripe, event);
    // A mismatch or an orphaned subscription is already logged, with its
    // detail, where it is found.
    if (result.status === "synced" || result.status === "no-record") {
      await recordIntegrationEvent({
        source: "STRIPE_WEBHOOK",
        ok: true,
        detail: `${event.type}: ${result.status}`,
      });
    }
    return NextResponse.json({ received: true });
  } catch {
    // handleStripeEvent logged the cause; Stripe retries on a 5xx.
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}
