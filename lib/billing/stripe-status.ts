import Stripe from "stripe";

/**
 * The admin Today "Signals" line "Stripe: connected" (Unit 17, owner
 * decision). The app still has no Stripe API integration for payments
 * (invoices and payment links are pasted in by hand); this only checks that
 * STRIPE_SECRET_KEY is set and accepted by Stripe. Cached for ten minutes so
 * the Today page does not call Stripe on every load.
 */

export type StripeConnection =
  | { state: "not-configured" }
  | { state: "connected" }
  | { state: "rejected" }
  | { state: "unreachable" };

const CACHE_MS = 10 * 60 * 1000;
let cached: { at: number; value: StripeConnection } | null = null;

export async function getStripeConnection(now = Date.now()): Promise<StripeConnection> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return { state: "not-configured" };
  if (cached && now - cached.at < CACHE_MS) return cached.value;

  let value: StripeConnection;
  try {
    const stripe = new Stripe(key, { maxNetworkRetries: 0, timeout: 5000 });
    await stripe.accounts.retrieveCurrent();
    value = { state: "connected" };
  } catch (error: unknown) {
    const type = (error as { type?: string } | null)?.type;
    value =
      type === "StripeAuthenticationError" || type === "StripePermissionError"
        ? { state: "rejected" }
        : { state: "unreachable" };
    // Message only: never log the key.
    console.error(
      "Stripe connection check failed",
      error instanceof Error ? error.message : String(error),
    );
  }
  cached = { at: now, value };
  return value;
}
