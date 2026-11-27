import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import type Stripe from "stripe";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * The ordering and failure rules of `lib/billing/subscriptions.ts`, with the
 * database and Stripe faked: an old Checkout Session is closed before a new
 * one opens, a failed expire stops the work, and a stale sync never
 * overwrites a newer one. The database behaviour itself is covered by
 * `lib/billing/subscriptions.integration.test.ts`.
 */
const subscriptionReference = prismaModel(
  "findFirst",
  "findMany",
  "findUnique",
  "updateMany",
  "updateManyAndReturn",
  "deleteMany",
);
const clientRelationship = prismaModel("findUnique");
const recordIntegrationEvent = mock.fn(async (_event: unknown) => undefined);

mock.module("@/lib/db/client", {
  namedExports: { prisma: { subscriptionReference, clientRelationship } },
});
mock.module("@/lib/integrations/events", { namedExports: { recordIntegrationEvent } });

type Billing = typeof import("@/lib/billing/subscriptions");
let billing: Billing;

const REL = "rel-1";
const REC = "rec-1";
const AWAITING = {
  id: REC,
  status: "AWAITING_PAYMENT",
  serviceType: "HOSTING",
  description: null,
  amountCents: 4500,
  currency: "USD",
  billingInterval: "MONTH",
  stripeSubscriptionId: null,
  stripeCheckoutSessionId: "cs_old",
  applicationSite: null,
  project: null,
};

/** A fake Stripe that records the order of its calls. */
function fakeStripe(options: { oldStatus?: string; expireFails?: boolean; cancelAt?: number | null } = {}) {
  const calls: string[] = [];
  const updates: unknown[] = [];
  const subscription = {
    id: "sub_1",
    status: "active",
    cancel_at_period_end: false,
    cancel_at: options.cancelAt ?? null,
    items: { data: [{ current_period_end: 1_800_000_000 }] },
    metadata: null,
  };
  const stripe = {
    checkout: {
      sessions: {
        retrieve: async (id: string) => {
          calls.push(`retrieve ${id}`);
          return { id, status: options.oldStatus ?? "open", subscription: null };
        },
        expire: async (id: string) => {
          calls.push(`expire ${id}`);
          if (options.expireFails) throw new Error("expire failed");
          return { id };
        },
        create: async () => {
          calls.push("create");
          return { id: "cs_new", url: "https://checkout.stripe.com/c/pay/new" };
        },
      },
    },
    subscriptions: {
      retrieve: async () => {
        calls.push("subscription retrieve");
        return subscription;
      },
      update: async (_id: string, params: unknown) => {
        updates.push(params);
        return subscription;
      },
    },
  };
  return { stripe: stripe as unknown as Stripe, calls, updates };
}

function checkoutInput() {
  return {
    clientRelationshipId: REL,
    recordId: REC,
    viewerEmail: async () => "viewer@example.test",
    appUrl: "http://localhost:3000",
  };
}

before(async () => {
  billing = await import("@/lib/billing/subscriptions");
});

beforeEach(() => {
  resetModels(subscriptionReference, clientRelationship);
  recordIntegrationEvent.mock.resetCalls();
  subscriptionReference.findFirst.mock.mockImplementation(async () => AWAITING);
  subscriptionReference.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  subscriptionReference.updateManyAndReturn.mock.mockImplementation(async () => [{ id: REC }]);
  subscriptionReference.deleteMany.mock.mockImplementation(async () => ({ count: 1 }));
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ stripeCustomerId: "cus_1" }));
});

test("checkout: the open previous session is expired before the new one is created", async () => {
  const fake = fakeStripe();
  const result = await billing.startSubscriptionCheckout(fake.stripe, checkoutInput());
  assert.equal(result.status, "redirect");
  assert.deepEqual(fake.calls, ["retrieve cs_old", "expire cs_old", "create"]);
  // The new id is claimed only over the session this call saw.
  assert.deepEqual(argsOf(subscriptionReference.updateMany).where, {
    id: REC,
    stripeSubscriptionId: null,
    stripeCheckoutSessionId: "cs_old",
  });
});

test("checkout: when the previous session cannot be expired, no second session is opened", async () => {
  const fake = fakeStripe({ expireFails: true });
  await assert.rejects(billing.startSubscriptionCheckout(fake.stripe, checkoutInput()), /expire failed/);
  assert.ok(!fake.calls.includes("create"));
  assert.equal(subscriptionReference.updateMany.mock.callCount(), 0);
});

test("checkout: an already expired previous session is not expired again", async () => {
  const fake = fakeStripe({ oldStatus: "expired" });
  await billing.startSubscriptionCheckout(fake.stripe, checkoutInput());
  assert.deepEqual(fake.calls, ["retrieve cs_old", "create"]);
});

test("checkout: losing the claim expires this call's own session", async () => {
  subscriptionReference.updateMany.mock.mockImplementation(async () => ({ count: 0 }));
  const fake = fakeStripe({ oldStatus: "expired" });
  const result = await billing.startSubscriptionCheckout(fake.stripe, checkoutInput());
  assert.equal(result.status, "busy");
  assert.equal(fake.calls.at(-1), "expire cs_new");
});

test("delete: an open session is expired first, and a failed expire deletes nothing", async () => {
  const ok = fakeStripe();
  assert.equal((await billing.deleteAwaitingSubscription(ok.stripe, REL, REC)).status, "deleted");
  assert.deepEqual(ok.calls, ["retrieve cs_old", "expire cs_old"]);

  subscriptionReference.deleteMany.mock.resetCalls();
  const failing = fakeStripe({ expireFails: true });
  await assert.rejects(billing.deleteAwaitingSubscription(failing.stripe, REL, REC), /expire failed/);
  assert.equal(subscriptionReference.deleteMany.mock.callCount(), 0);
});

test("delete: a paid session, or a record past Awaiting payment, is never deleted", async () => {
  const paid = fakeStripe({ oldStatus: "complete" });
  assert.equal((await billing.deleteAwaitingSubscription(paid.stripe, REL, REC)).status, "billing-started");

  subscriptionReference.findFirst.mock.mockImplementation(async () => ({ ...AWAITING, status: "ACTIVE" }));
  assert.equal((await billing.deleteAwaitingSubscription(null, REL, REC)).status, "not-awaiting");
  assert.equal(subscriptionReference.deleteMany.mock.callCount(), 0);
  // The record is read once, scoped to the relationship.
  assert.deepEqual(argsOf(subscriptionReference.findFirst).where, { id: REC, clientRelationshipId: REL });
});

test("sync: a write only lands on a record with no newer read", async () => {
  const fake = fakeStripe();
  const before = Date.now();
  assert.deepEqual(await billing.syncStripeSubscription(fake.stripe, "sub_1"), {
    status: "synced",
    recordId: REC,
  });
  const args = argsOf(subscriptionReference.updateManyAndReturn);
  const readAt = (args.data as { stripeSyncedAt: Date }).stripeSyncedAt;
  assert.ok(readAt.getTime() >= before && readAt.getTime() <= Date.now());
  assert.deepEqual(args.where, {
    stripeSubscriptionId: "sub_1",
    OR: [{ stripeSyncedAt: null }, { stripeSyncedAt: { lte: readAt } }],
  });
});

test("sync: a stale read is dropped but still reports the record as synced", async () => {
  subscriptionReference.updateManyAndReturn.mock.mockImplementation(async () => []);
  subscriptionReference.findUnique.mock.mockImplementation(async () => ({ id: REC }));
  const fake = fakeStripe();
  assert.deepEqual(await billing.syncStripeSubscription(fake.stripe, "sub_1"), {
    status: "synced",
    recordId: REC,
  });
  assert.equal(subscriptionReference.updateMany.mock.callCount(), 0);
});

test("webhook: subscription events sync; invoice events are ignored without calling Stripe", async () => {
  const fake = fakeStripe();
  const synced = await billing.handleStripeEvent(fake.stripe, {
    type: "customer.subscription.updated",
    data: { object: { id: "sub_1" } },
  });
  assert.equal(synced.status, "synced");

  fake.calls.length = 0;
  for (const type of ["invoice.paid", "invoice.payment_failed"]) {
    const result = await billing.handleStripeEvent(fake.stripe, {
      type,
      data: { object: { parent: { subscription_details: { subscription: "sub_1" } } } },
    });
    assert.equal(result.status, "ignored", type);
  }
  assert.deepEqual(fake.calls, []);
});

test("billing-portal return: live subscriptions are re-read, canceled ones are not", async () => {
  subscriptionReference.findMany.mock.mockImplementation(async () => [
    { stripeSubscriptionId: "sub_1" },
    { stripeSubscriptionId: "sub_2" },
  ]);
  const fake = fakeStripe();
  await billing.syncRelationshipSubscriptions(fake.stripe, REL);
  const { OR, ...where } = argsOf(subscriptionReference.findMany).where as {
    OR: [unknown, { stripeSyncedAt: { lt: Date } }];
  };
  assert.deepEqual(where, {
    clientRelationshipId: REL,
    stripeSubscriptionId: { not: null },
    status: { not: "CANCELED" },
  });
  // Records synced in the last few seconds are skipped.
  assert.deepEqual(OR[0], { stripeSyncedAt: null });
  const freshAfter = OR[1].stripeSyncedAt.lt;
  assert.ok(Math.abs(Date.now() - 5_000 - freshAfter.getTime()) < 1_000);
  assert.deepEqual(fake.calls, ["subscription retrieve", "subscription retrieve"]);
});

test("keep subscription: clears a cancel_at date, else unsets the period-end flag", async () => {
  subscriptionReference.findFirst.mock.mockImplementation(async () => ({
    stripeSubscriptionId: "sub_1",
    amountCents: 4500,
  }));
  const scheduled = fakeStripe({ cancelAt: 1_800_000_000 });
  await billing.setCancelAtPeriodEnd(scheduled.stripe, REL, REC, false);
  assert.deepEqual(scheduled.updates, [{ cancel_at: "" }]);

  const flagged = fakeStripe();
  await billing.setCancelAtPeriodEnd(flagged.stripe, REL, REC, false);
  assert.deepEqual(flagged.updates, [{ cancel_at_period_end: false }]);

  const cancel = fakeStripe();
  await billing.setCancelAtPeriodEnd(cancel.stripe, REL, REC, true);
  assert.deepEqual(cancel.updates, [{ cancel_at_period_end: true }]);
  assert.deepEqual(cancel.calls, []);
});
