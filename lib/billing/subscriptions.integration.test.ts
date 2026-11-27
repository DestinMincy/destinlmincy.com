import "dotenv/config";

import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";

import type Stripe from "stripe";

import { prisma } from "@/lib/db/client";

import type { StripeSubscriptionLike } from "./subscription-state";
import {
  applyStripeSubscription,
  cancelLegacySubscription,
  deleteAwaitingSubscription,
  handleStripeEvent,
  startSubscriptionCheckout,
  openBillingPortal,
  setCancelAtPeriodEnd,
  syncCheckoutReturn,
  syncRelationshipSubscriptions,
} from "./subscriptions";

/**
 * Unit 18 against a real database with a fake Stripe client: the record is
 * only ever written from Stripe's copy, never overwritten by a second
 * subscription, and one record never has two payable Checkout Sessions.
 */

const prefix = `itest-stripe-${Date.now()}`;
let sequence = 0;
let relationshipId = "";
let recordId = "";
/** Customer ids are unique per Stripe account, so across tests too. */
let customerCount = 0;

interface Session {
  id: string;
  url: string;
  status: string;
  subscription: string | null;
  metadata: Record<string, string>;
}

interface CreatedSession {
  mode: string;
  customer: string;
  line_items: { price_data: unknown }[];
  subscription_data: { metadata: Record<string, string>; description?: string };
  success_url: string;
}

function subscription(
  id: string,
  metadata: Record<string, string> | null,
  status = "active",
): StripeSubscriptionLike {
  return {
    id,
    status,
    cancel_at_period_end: false,
    cancel_at: null,
    items: { data: [{ current_period_end: 1_800_000_000 }] },
    metadata,
  };
}

/** A fake Stripe holding sessions and subscriptions in memory. */
function fakeStripe() {
  const sessions = new Map<string, Session>();
  const subscriptions = new Map<string, StripeSubscriptionLike>();
  const created: CreatedSession[] = [];
  const expired: string[] = [];
  const customers: { params: { email?: string } }[] = [];
  let n = 0;
  const stripe = {
    customers: {
      create: async (params: { email?: string }) => {
        customers.push({ params });
        customerCount += 1;
        return { id: `cus_${prefix}_${customerCount}` };
      },
    },
    checkout: {
      sessions: {
        create: async (params: CreatedSession & { metadata: Record<string, string> }) => {
          created.push(params);
          n += 1;
          const session: Session = {
            id: `cs_test_${prefix.replace(/-/g, "_")}_${n}`,
            url: `https://checkout.stripe.com/c/pay/${n}`,
            status: "open",
            subscription: null,
            metadata: params.metadata,
          };
          sessions.set(session.id, session);
          return session;
        },
        retrieve: async (id: string) => {
          const session = sessions.get(id);
          if (!session) throw new Error("no such session");
          return session;
        },
        expire: async (id: string) => {
          expired.push(id);
          const session = sessions.get(id);
          if (session?.status !== "open") throw new Error("not open");
          session.status = "expired";
          return session;
        },
      },
    },
    subscriptions: {
      retrieve: async (id: string) => {
        const found = subscriptions.get(id);
        if (!found) throw new Error("no such subscription");
        return found;
      },
    },
  };
  /** The client pays session `id`: Stripe creates subscription `subId`. */
  function pay(id: string, subId: string, status = "active") {
    const session = sessions.get(id)!;
    session.status = "complete";
    session.subscription = subId;
    subscriptions.set(subId, subscription(subId, session.metadata, status));
  }
  return {
    stripe: stripe as unknown as Stripe,
    sessions,
    subscriptions,
    created,
    expired,
    customers,
    pay,
  };
}

function input() {
  return {
    clientRelationshipId: relationshipId,
    recordId,
    viewerEmail: async () => "viewer@example.test",
    appUrl: "http://localhost:3000/",
  };
}

function meta() {
  return { subscriptionReferenceId: recordId, clientRelationshipId: relationshipId };
}

async function row() {
  return prisma.subscriptionReference.findUniqueOrThrow({ where: { id: recordId } });
}

beforeEach(async () => {
  sequence += 1;
  const relationship = await prisma.clientRelationship.create({
    data: {
      name: `${prefix} ${sequence}`,
      slug: `${prefix}-${sequence}`,
      primaryContactEmail: `owner-${sequence}@example.test`,
    },
    select: { id: true },
  });
  relationshipId = relationship.id;
  const record = await prisma.subscriptionReference.create({
    data: {
      clientRelationshipId: relationshipId,
      serviceType: "HOSTING",
      status: "AWAITING_PAYMENT",
      amountCents: 4500,
      billingInterval: "MONTH",
      description: "Hosting for the bakery site",
    },
    select: { id: true },
  });
  recordId = record.id;
});

after(async () => {
  await prisma.clientRelationship.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.$disconnect();
});

test("checkout opens one session with the record's price, customer and metadata", async () => {
  const fake = fakeStripe();
  const result = await startSubscriptionCheckout(fake.stripe, input());

  assert.equal(result.status, "redirect");
  const params = fake.created[0]!;
  assert.equal(params.mode, "subscription");
  const customerId = params.customer;
  assert.match(customerId, /^cus_/);
  assert.deepEqual(params.line_items[0]!.price_data, {
    currency: "usd",
    unit_amount: 4500,
    recurring: { interval: "month" },
    product_data: { name: "Hosting" },
  });
  assert.deepEqual(params.subscription_data.metadata, meta());
  assert.equal(params.subscription_data.description, "Hosting for the bakery site");
  assert.equal(
    params.success_url,
    "http://localhost:3000/portal/subscriptions?checkout={CHECKOUT_SESSION_ID}",
  );
  // The Customer uses the primary contact email, and is saved on the relationship.
  assert.equal(fake.customers[0]!.params.email, `owner-${sequence}@example.test`);
  const relationship = await prisma.clientRelationship.findUniqueOrThrow({
    where: { id: relationshipId },
  });
  assert.equal(relationship.stripeCustomerId, customerId);
  assert.equal((await row()).stripeCheckoutSessionId, [...fake.sessions.keys()][0]);
});

test("a second Set up payment expires the first session and reuses the Customer", async () => {
  const fake = fakeStripe();
  await startSubscriptionCheckout(fake.stripe, input());
  const first = (await row()).stripeCheckoutSessionId!;
  await startSubscriptionCheckout(fake.stripe, input());

  assert.equal(fake.customers.length, 1);
  assert.deepEqual(fake.expired, [first]);
  assert.equal(fake.sessions.get(first)!.status, "expired");
  assert.notEqual((await row()).stripeCheckoutSessionId, first);
});

test("a completed earlier session is synced instead of opening another", async () => {
  const fake = fakeStripe();
  await startSubscriptionCheckout(fake.stripe, input());
  const first = (await row()).stripeCheckoutSessionId!;
  fake.pay(first, `sub_${prefix}_paid`);

  const result = await startSubscriptionCheckout(fake.stripe, input());

  assert.equal(result.status, "already-set-up");
  assert.equal(fake.created.length, 1);
  const saved = await row();
  assert.equal(saved.status, "ACTIVE");
  assert.equal(saved.stripeSubscriptionId, `sub_${prefix}_paid`);
  assert.equal(saved.stripeCheckoutSessionId, null);
  assert.equal(saved.currentPeriodEndsAt?.getTime(), 1_800_000_000_000);
});

test("two setups at once leave only one payable session", async () => {
  const fake = fakeStripe();
  const results = await Promise.all([
    startSubscriptionCheckout(fake.stripe, input()),
    startSubscriptionCheckout(fake.stripe, input()),
  ]);
  const open = [...fake.sessions.values()].filter((session) => session.status === "open");
  assert.equal(open.length, 1);
  assert.equal(open[0]!.id, (await row()).stripeCheckoutSessionId);
  assert.ok(results.some((result) => result.status === "redirect"));
});

test("the Checkout return syncs only a session made for this relationship", async () => {
  const fake = fakeStripe();
  await startSubscriptionCheckout(fake.stripe, input());
  const id = (await row()).stripeCheckoutSessionId!;
  fake.pay(id, `sub_${prefix}_return`);

  // Another relationship's records hold no such session: no Stripe call.
  assert.equal((await syncCheckoutReturn(fake.stripe, id, "another-relationship")).status, "not-pending");
  assert.equal((await syncCheckoutReturn(fake.stripe, "not-a-session", relationshipId)).status, "invalid");
  assert.equal((await row()).status, "AWAITING_PAYMENT");

  assert.equal((await syncCheckoutReturn(fake.stripe, id, relationshipId)).status, "synced");
  assert.equal((await row()).status, "ACTIVE");
});

test("a second subscription never replaces the record's first", async () => {
  assert.equal((await applyStripeSubscription(subscription(`sub_${prefix}_a`, meta()))).status, "synced");
  const result = await applyStripeSubscription(subscription(`sub_${prefix}_b`, meta(), "past_due"));

  assert.equal(result.status, "mismatch");
  const saved = await row();
  assert.equal(saved.stripeSubscriptionId, `sub_${prefix}_a`);
  assert.equal(saved.status, "ACTIVE");
});

test("metadata naming another relationship claims nothing", async () => {
  const result = await applyStripeSubscription(
    subscription(`sub_${prefix}_x`, { subscriptionReferenceId: recordId, clientRelationshipId: "wrong" }),
  );
  assert.equal(result.status, "no-record");
  assert.equal((await row()).stripeSubscriptionId, null);
});

test("later states follow Stripe: past due, canceling, canceled", async () => {
  const id = `sub_${prefix}_life`;
  await applyStripeSubscription(subscription(id, meta()));
  await applyStripeSubscription(subscription(id, null, "past_due"));
  assert.equal((await row()).status, "PAST_DUE");

  await applyStripeSubscription({ ...subscription(id, null), cancel_at_period_end: true });
  const ending = await row();
  assert.equal(ending.status, "ACTIVE");
  assert.equal(ending.cancelAtPeriodEnd, true);

  await applyStripeSubscription(subscription(id, null, "canceled"));
  assert.equal((await row()).status, "CANCELED");
});

test("a subscription event re-reads Stripe; invoice and other events are ignored", async () => {
  const fake = fakeStripe();
  const id = `sub_${prefix}_evt`;
  fake.subscriptions.set(id, subscription(id, meta(), "past_due"));

  // A failed payment arrives as the subscription's own update.
  const result = await handleStripeEvent(fake.stripe, {
    type: "customer.subscription.updated",
    data: { object: { id } },
  });
  assert.equal(result.status, "synced");
  assert.equal((await row()).status, "PAST_DUE");

  for (const type of ["invoice.payment_failed", "invoice.paid", "customer.created"]) {
    const ignored = await handleStripeEvent(fake.stripe, {
      type,
      data: { object: { parent: { subscription_details: { subscription: id } } } },
    });
    assert.equal(ignored.status, "ignored", type);
  }
});

test("delete expires the open session first, and refuses once the client has paid", async () => {
  const fake = fakeStripe();
  await startSubscriptionCheckout(fake.stripe, input());
  const open = (await row()).stripeCheckoutSessionId!;
  assert.equal((await deleteAwaitingSubscription(fake.stripe, relationshipId, recordId)).status, "deleted");
  assert.deepEqual(fake.expired, [open]);

  const second = await prisma.subscriptionReference.create({
    data: {
      clientRelationshipId: relationshipId,
      serviceType: "MAINTENANCE",
      status: "AWAITING_PAYMENT",
      amountCents: 9900,
      billingInterval: "YEAR",
    },
    select: { id: true },
  });
  recordId = second.id;
  await startSubscriptionCheckout(fake.stripe, input());
  fake.pay((await row()).stripeCheckoutSessionId!, `sub_${prefix}_late`);

  const result = await deleteAwaitingSubscription(fake.stripe, relationshipId, recordId);
  assert.equal(result.status, "billing-started");
  assert.equal((await row()).stripeSubscriptionId, `sub_${prefix}_late`);
  // Once billing has started, the record itself refuses a delete.
  assert.equal(
    (await deleteAwaitingSubscription(fake.stripe, relationshipId, recordId)).status,
    "not-awaiting",
  );
});

test("a Set up payment that starts during a delete keeps its record and session", async () => {
  const fake = fakeStripe();
  await startSubscriptionCheckout(fake.stripe, input());
  const sessions = fake.stripe.checkout.sessions as unknown as {
    expire: (id: string) => Promise<unknown>;
  };
  const expire = sessions.expire;
  let raced = "";
  // The client clicks Set up payment while the admin's delete is expiring
  // the old session.
  sessions.expire = async (id: string) => {
    const result = await expire(id);
    sessions.expire = expire;
    raced = (await startSubscriptionCheckout(fake.stripe, input())).status;
    return result;
  };

  const result = await deleteAwaitingSubscription(fake.stripe, relationshipId, recordId);

  assert.equal(raced, "redirect");
  assert.equal(result.status, "billing-started", "the delete must not remove the record");
  const kept = await row();
  assert.equal(fake.sessions.get(kept.stripeCheckoutSessionId!)?.status, "open");
});

test("a paid subscription whose record is gone is flagged, not counted as synced", async () => {
  const missing = `${prefix}-deleted-record`;
  const result = await applyStripeSubscription(
    subscription(`sub_${prefix}_orphan`, {
      subscriptionReferenceId: missing,
      clientRelationshipId: relationshipId,
    }),
  );
  assert.equal(result.status, "orphaned");
  const flagged = await prisma.integrationEvent.findFirst({
    where: { source: "STRIPE_WEBHOOK", ok: false, detail: { contains: missing } },
  });
  assert.ok(flagged, "an orphaned subscription must be recorded as a failure");
  await prisma.integrationEvent.deleteMany({ where: { detail: { contains: missing } } });
});

test("the billing-portal return skips subscriptions synced moments ago", async () => {
  await applyStripeSubscription(subscription(`sub_${prefix}_fresh`, meta()));
  // The fake knows no such subscription: a Stripe call would reject.
  await assert.doesNotReject(syncRelationshipSubscriptions(fakeStripe().stripe, relationshipId));
});

test("a slower, older sync never overwrites a newer one", async () => {
  const id = `sub_${prefix}_stale`;
  const newer = new Date();
  const older = new Date(newer.getTime() - 5_000);
  await applyStripeSubscription(subscription(id, meta(), "past_due"), newer);

  // The older read lands last: it is dropped, and still reports the record.
  const result = await applyStripeSubscription(subscription(id, meta()), older);
  assert.deepEqual(result, { status: "synced", recordId });
  const saved = await row();
  assert.equal(saved.status, "PAST_DUE");
  assert.equal(saved.stripeSyncedAt?.getTime(), newer.getTime());
});

test("Cancel subscription opens Stripe's cancel step for this client's subscription only", async () => {
  const meta2 = meta();
  await applyStripeSubscription(subscription(`sub_${prefix}_cancel`, meta2));
  await prisma.clientRelationship.update({
    where: { id: relationshipId },
    data: { stripeCustomerId: `cus_${prefix}_portal_${sequence}` },
  });
  const configs: unknown[] = [];
  const sessions: Record<string, unknown>[] = [];
  const stripe = {
    billingPortal: {
      configurations: {
        list: async () => ({ data: [] }),
        create: async (params: unknown) => {
          configs.push(params);
          return { id: "bpc_test" };
        },
        update: async () => ({ id: "bpc_test" }),
      },
      sessions: {
        create: async (params: Record<string, unknown>) => {
          sessions.push(params);
          return { url: "https://billing.stripe.com/p/session/test" };
        },
      },
    },
  } as unknown as Stripe;
  const back = "http://localhost:3000/portal/subscriptions?billing=updated";

  // Another relationship's record, or one without a Stripe subscription: no link.
  assert.equal(await openBillingPortal(stripe, relationshipId, back, "someone-elses-record"), null);

  const url = await openBillingPortal(stripe, relationshipId, back, recordId);
  assert.equal(url, "https://billing.stripe.com/p/session/test");
  assert.deepEqual(sessions.at(-1)!.flow_data, {
    type: "subscription_cancel",
    subscription_cancel: { subscription: `sub_${prefix}_cancel` },
    after_completion: { type: "redirect", redirect: { return_url: back } },
  });

  // The portal lets clients cancel at period end, never mid-period with proration.
  const features = (configs[0] as { features: Record<string, unknown> } | undefined)?.features;
  if (features) {
    assert.deepEqual(features.subscription_cancel, {
      enabled: true,
      mode: "at_period_end",
      proration_behavior: "none",
    });
  }
});

test("a client cancels a hand-billed subscription once, and only their own", async () => {
  const legacy = await prisma.subscriptionReference.create({
    data: {
      clientRelationshipId: relationshipId,
      serviceType: "MAINTENANCE",
      status: "ACTIVE",
      currentPeriodEndsAt: new Date("2026-12-31T00:00:00Z"),
    },
    select: { id: true },
  });

  assert.equal(await cancelLegacySubscription("another-relationship", legacy.id), false);
  // A Stripe-billed record is never cancelled this way (Stripe does it).
  assert.equal(await cancelLegacySubscription(relationshipId, recordId), false);

  assert.equal(await cancelLegacySubscription(relationshipId, legacy.id), true);
  assert.equal(await cancelLegacySubscription(relationshipId, legacy.id), false, "already canceling");
  const saved = await prisma.subscriptionReference.findUniqueOrThrow({ where: { id: legacy.id } });
  assert.equal(saved.cancelAtPeriodEnd, true);
  assert.equal(saved.status, "ACTIVE", "it runs to the end of the paid period");

  // The admin can keep it, with no Stripe involved.
  const kept = await setCancelAtPeriodEnd(null, relationshipId, legacy.id, false);
  assert.equal(kept.status, "synced");
  assert.equal(
    (await prisma.subscriptionReference.findUniqueOrThrow({ where: { id: legacy.id } })).cancelAtPeriodEnd,
    false,
  );
});
