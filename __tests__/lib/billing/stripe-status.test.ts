import assert from "node:assert/strict";
import test from "node:test";

import { getStripeConnection } from "@/lib/billing/stripe-status";

/**
 * Signals "Stripe: connected" (Unit 17). Without a key there is nothing to
 * check and Stripe must not be called.
 */
test("no STRIPE_SECRET_KEY reads as not configured", async () => {
  const saved = process.env.STRIPE_SECRET_KEY;
  try {
    delete process.env.STRIPE_SECRET_KEY;
    assert.deepEqual(await getStripeConnection(), { state: "not-configured" });
    process.env.STRIPE_SECRET_KEY = "   ";
    assert.deepEqual(await getStripeConnection(), { state: "not-configured" });
  } finally {
    if (saved === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = saved;
  }
});
