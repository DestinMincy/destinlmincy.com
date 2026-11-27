import { errorMessage } from "@/lib/errors";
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

/** The one Stripe call the check makes. Replaceable so tests never reach Stripe. */
export type StripeProbe = (key: string) => Promise<unknown>;

const probeStripe: StripeProbe = (key) =>
  new Stripe(key, { maxNetworkRetries: 0, timeout: 5000 }).accounts.retrieveCurrent();

export async function getStripeConnection(
  now = Date.now(),
  probe: StripeProbe = probeStripe,
): Promise<StripeConnection> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return { state: "not-configured" };
  if (cached && now - cached.at < CACHE_MS) return cached.value;

  let value: StripeConnection;
  try {
    await probe(key);
    value = { state: "connected" };
  } catch (error: unknown) {
    const type = (error as { type?: string } | null)?.type;
    // A permission error means Stripe accepted the key and it is a restricted
    // key without account read access: the key works, so it is connected.
    value =
      type === "StripePermissionError"
        ? { state: "connected" }
        : type === "StripeAuthenticationError"
          ? { state: "rejected" }
          : { state: "unreachable" };
    // Message only: never log the key.
    console.error(
      "Stripe connection check failed",
      errorMessage(error),
    );
  }
  cached = { at: now, value };
  return value;
}
