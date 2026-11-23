import assert from "node:assert/strict";
import test from "node:test";

import { getStripeConnection } from "@/lib/billing/stripe-status";
import type { StripeProbe } from "@/lib/billing/stripe-status";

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

/**
 * The probe stands in for the Stripe call, so nothing here reaches Stripe.
 * Each check uses a time past the ten minute cache of the one before it.
 */
const HOUR = 60 * 60 * 1000;

function stripeError(type: string): StripeProbe {
  return async () => {
    throw Object.assign(new Error(type), { type });
  };
}

async function withKey<T>(run: () => Promise<T>): Promise<T> {
  const saved = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = "placeholder-key-for-tests";
  try {
    return await run();
  } finally {
    if (saved === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = saved;
  }
}

test("an accepted key reads as connected", async () => {
  await withKey(async () => {
    assert.deepEqual(await getStripeConnection(1 * HOUR, async () => ({})), {
      state: "connected",
    });
  });
});

test("a restricted key authenticated, so it reads as connected, not rejected", async () => {
  await withKey(async () => {
    assert.deepEqual(
      await getStripeConnection(2 * HOUR, stripeError("StripePermissionError")),
      { state: "connected" },
    );
  });
});

test("a key Stripe does not recognise reads as rejected", async () => {
  await withKey(async () => {
    assert.deepEqual(
      await getStripeConnection(3 * HOUR, stripeError("StripeAuthenticationError")),
      { state: "rejected" },
    );
  });
});

test("any other failure reads as unreachable", async () => {
  await withKey(async () => {
    assert.deepEqual(
      await getStripeConnection(4 * HOUR, stripeError("StripeConnectionError")),
      { state: "unreachable" },
    );
  });
});

test("a result is reused for ten minutes without asking Stripe again", async () => {
  await withKey(async () => {
    let calls = 0;
    const probe: StripeProbe = async () => {
      calls += 1;
      return {};
    };
    await getStripeConnection(5 * HOUR, probe);
    await getStripeConnection(5 * HOUR + 9 * 60 * 1000, probe);
    assert.equal(calls, 1);
    await getStripeConnection(5 * HOUR + 11 * 60 * 1000, probe);
    assert.equal(calls, 2);
  });
});
