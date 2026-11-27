import Stripe from "stripe";

import { errorMessage } from "@/lib/errors";
import {
  isStripeBilled,
  recordFieldsFromStripe,
  SERVICE_LABEL,
  type StripeSubscriptionLike,
} from "@/lib/billing/subscription-state";
import { prisma } from "@/lib/db/client";
import { recordIntegrationEvent } from "@/lib/integrations/events";

/**
 * Stripe subscription billing (Unit 18, `context/specs/18-stripe-subscriptions.md`).
 *
 * Stripe is the source of truth for a Stripe-backed record. Everything here
 * writes only what it has just read back from Stripe, never what a browser
 * said. Every function takes the Stripe client as its first argument so the
 * tests can pass a fake; callers use `getStripe()`.
 */

/** The app's billing-portal configuration is found again by this metadata. */
const PORTAL_CONFIG_METADATA = { app: "destinlmincy" } as const;

let cachedClient: { key: string; stripe: Stripe } | null = null;
let cachedPortalConfigurationId: string | null = null;

/** The shared Stripe client, or null when STRIPE_SECRET_KEY is not set. */
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return null;
  if (cachedClient?.key !== key) {
    cachedClient = { key, stripe: new Stripe(key, { maxNetworkRetries: 2, timeout: 20_000 }) };
    cachedPortalConfigurationId = null;
  }
  return cachedClient.stripe;
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

// ── Sync ─────────────────────────────────────────────────────────────────────

export type SyncResult =
  | { status: "synced"; recordId: string }
  /** No record claims this subscription (not created by this app). */
  | { status: "no-record" }
  /** Its metadata names a record that no longer exists: billing with no record. */
  | { status: "orphaned"; recordId: string }
  /** The named record already holds a different Stripe subscription. */
  | { status: "mismatch"; recordId: string };

/**
 * Writes a Stripe subscription onto its record. The record is the one that
 * already holds this subscription id, else the one its metadata names, and
 * only when the metadata relationship matches. A record holding a different
 * subscription is never overwritten.
 */
export async function applyStripeSubscription(
  subscription: StripeSubscriptionLike,
  readAt: Date = new Date(),
): Promise<SyncResult> {
  const fields = { ...recordFieldsFromStripe(subscription), stripeSyncedAt: readAt };

  /**
   * Writes onto the record already holding this subscription, unless a newer
   * read is on it: of two concurrent syncs, the later read wins whichever
   * write lands last. The holder's id, or null when no record holds it.
   * The read times come from this server's clock, so this ordering assumes
   * one app server (the deployment model); behind several, it would need a
   * Stripe-side order instead.
   */
  async function writeHeld(): Promise<string | null> {
    const [written] = await prisma.subscriptionReference.updateManyAndReturn({
      where: {
        stripeSubscriptionId: subscription.id,
        OR: [{ stripeSyncedAt: null }, { stripeSyncedAt: { lte: readAt } }],
      },
      data: fields,
      select: { id: true },
    });
    if (written) return written.id;
    const holder = await prisma.subscriptionReference.findUnique({
      where: { stripeSubscriptionId: subscription.id },
      select: { id: true },
    });
    return holder?.id ?? null;
  }

  const heldId = await writeHeld();
  if (heldId) return { status: "synced", recordId: heldId };

  const recordId = subscription.metadata?.subscriptionReferenceId;
  const clientRelationshipId = subscription.metadata?.clientRelationshipId;
  if (!recordId || !clientRelationshipId) return { status: "no-record" };

  // First sight of this subscription: claim the record only while it holds
  // none, so a second subscription can never replace the first.
  const claimed = await prisma.subscriptionReference.updateMany({
    where: { id: recordId, clientRelationshipId, stripeSubscriptionId: null },
    data: { ...fields, stripeSubscriptionId: subscription.id, stripeCheckoutSessionId: null },
  });
  if (claimed.count === 1) return { status: "synced", recordId };

  const record = await prisma.subscriptionReference.findUnique({
    where: { id: recordId },
    select: { stripeSubscriptionId: true, clientRelationshipId: true },
  });
  if (!record) {
    // Paid for, but its record is gone (deleted while Checkout was open):
    // Stripe bills a subscription the app no longer shows. Flag it.
    const detail = `Subscription ${subscription.id} names record ${recordId}, which no longer exists. Cancel it in Stripe if it should not bill.`;
    console.error("Stripe subscription without a record", detail);
    await recordIntegrationEvent({ source: "STRIPE_WEBHOOK", ok: false, detail });
    return { status: "orphaned", recordId };
  }
  if (record.clientRelationshipId !== clientRelationshipId) return { status: "no-record" };
  if (record.stripeSubscriptionId === subscription.id) {
    // A concurrent sync claimed it between the two writes above.
    await writeHeld();
    return { status: "synced", recordId };
  }

  const detail = `Subscription ${subscription.id} names record ${recordId}, which holds ${record.stripeSubscriptionId}. Not applied.`;
  console.error("Stripe subscription mismatch", detail);
  await recordIntegrationEvent({ source: "STRIPE_WEBHOOK", ok: false, detail });
  return { status: "mismatch", recordId };
}

/**
 * Re-reads one subscription from Stripe and applies it. The time is taken
 * before the read, so a slower concurrent sync cannot overwrite a newer one.
 */
export async function syncStripeSubscription(
  stripe: Stripe,
  stripeSubscriptionId: string,
): Promise<SyncResult> {
  const readAt = new Date();
  const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
  return applyStripeSubscription(subscription as unknown as StripeSubscriptionLike, readAt);
}

/** Admin "Sync from Stripe" for one record. */
export async function syncSubscriptionRecord(
  stripe: Stripe,
  clientRelationshipId: string,
  recordId: string,
): Promise<SyncResult | { status: "not-linked" }> {
  const record = await prisma.subscriptionReference.findFirst({
    where: { id: recordId, clientRelationshipId },
    select: { stripeSubscriptionId: true, stripeCheckoutSessionId: true },
  });
  if (!record) return { status: "no-record" };
  if (record.stripeSubscriptionId) {
    return syncStripeSubscription(stripe, record.stripeSubscriptionId);
  }
  // Paid on Checkout but not synced yet (the webhook has not arrived).
  if (record.stripeCheckoutSessionId) {
    const session = await stripe.checkout.sessions.retrieve(record.stripeCheckoutSessionId);
    const subscriptionId = session.status === "complete" ? idOf(session.subscription) : null;
    if (subscriptionId) return syncStripeSubscription(stripe, subscriptionId);
  }
  return { status: "not-linked" };
}

const CHECKOUT_SESSION_ID = /^cs_[A-Za-z0-9_]{1,200}$/;

/** How recently synced a record must be for the portal's return to skip it. */
const RESYNC_AFTER_MS = 5_000;

/**
 * The portal's return from Checkout (`?checkout=<session id>`): syncs the
 * session's subscription so the page is right before the webhook arrives.
 * Stripe is asked only about a session one of this relationship's records
 * still holds; any other id (already synced by the webhook, or not this
 * client's) answers "not-pending" without a Stripe call.
 */
export async function syncCheckoutReturn(
  stripe: Stripe,
  sessionId: string,
  clientRelationshipId: string,
): Promise<SyncResult | { status: "open" } | { status: "invalid" } | { status: "not-pending" }> {
  if (!CHECKOUT_SESSION_ID.test(sessionId)) return { status: "invalid" };
  const pending = await prisma.subscriptionReference.findFirst({
    where: { clientRelationshipId, stripeCheckoutSessionId: sessionId },
    select: { id: true },
  });
  if (!pending) return { status: "not-pending" };
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.metadata?.clientRelationshipId !== clientRelationshipId) {
    return { status: "invalid" };
  }
  const subscriptionId = idOf(session.subscription);
  if (session.status !== "complete" || !subscriptionId) return { status: "open" };
  return syncStripeSubscription(stripe, subscriptionId);
}

// ── Checkout ─────────────────────────────────────────────────────────────────

/**
 * The relationship's one Stripe Customer, created on first use. The
 * idempotency key and the conditional write make concurrent setups share one
 * Customer. `fallbackEmail` is only called when a Customer must be created
 * and the relationship has no primary contact email.
 */
export async function ensureStripeCustomer(
  stripe: Stripe,
  clientRelationshipId: string,
  fallbackEmail: () => Promise<string>,
): Promise<string | null> {
  const relationship = await prisma.clientRelationship.findUnique({
    where: { id: clientRelationshipId },
    select: { stripeCustomerId: true, name: true, legalName: true, primaryContactEmail: true },
  });
  if (!relationship) return null;
  if (relationship.stripeCustomerId) return relationship.stripeCustomerId;

  const email =
    relationship.primaryContactEmail?.trim() || (await fallbackEmail()).trim() || undefined;
  const customer = await stripe.customers.create(
    {
      name: relationship.legalName?.trim() || relationship.name,
      email,
      metadata: { clientRelationshipId },
    },
    { idempotencyKey: `customer-${clientRelationshipId}-${email ?? "none"}` },
  );
  await prisma.clientRelationship.updateMany({
    where: { id: clientRelationshipId, stripeCustomerId: null },
    data: { stripeCustomerId: customer.id },
  });
  const saved = await prisma.clientRelationship.findUnique({
    where: { id: clientRelationshipId },
    select: { stripeCustomerId: true },
  });
  return saved?.stripeCustomerId ?? null;
}

export type CheckoutResult =
  | { status: "redirect"; url: string }
  /** Payment is already set up (or was just completed elsewhere). */
  | { status: "already-set-up" }
  | { status: "not-found" }
  /** Another setup started at the same moment; the client can try again. */
  | { status: "busy" };

/**
 * Opens a Stripe Checkout Session to set up payment for an Awaiting payment
 * record. At most one session is left open per record: a completed previous
 * session is synced instead of opening another, an open one is expired
 * before the new one exists, and the new session id is claimed with a
 * conditional update. A failed expire throws: the old session may still be
 * payable, so no second one is opened.
 */
export async function startSubscriptionCheckout(
  stripe: Stripe,
  input: {
    clientRelationshipId: string;
    recordId: string;
    /** Read only if a Stripe Customer has to be created. */
    viewerEmail: () => Promise<string>;
    appUrl: string;
  },
): Promise<CheckoutResult> {
  const record = await prisma.subscriptionReference.findFirst({
    where: { id: input.recordId, clientRelationshipId: input.clientRelationshipId },
    select: {
      id: true,
      status: true,
      serviceType: true,
      description: true,
      amountCents: true,
      currency: true,
      billingInterval: true,
      stripeSubscriptionId: true,
      stripeCheckoutSessionId: true,
      applicationSite: { select: { name: true } },
      project: { select: { name: true } },
    },
  });
  if (!record || !isStripeBilled(record) || !record.billingInterval) {
    return { status: "not-found" };
  }
  if (record.stripeSubscriptionId || record.status !== "AWAITING_PAYMENT") {
    return { status: "already-set-up" };
  }

  const previous = record.stripeCheckoutSessionId;
  if (previous) {
    const session = await stripe.checkout.sessions.retrieve(previous);
    const subscriptionId = session.status === "complete" ? idOf(session.subscription) : null;
    if (subscriptionId) {
      await syncStripeSubscription(stripe, subscriptionId);
      return { status: "already-set-up" };
    }
    if (session.status === "open") await stripe.checkout.sessions.expire(previous);
  }

  const customer = await ensureStripeCustomer(stripe, input.clientRelationshipId, input.viewerEmail);
  if (!customer) return { status: "not-found" };

  const service = SERVICE_LABEL[record.serviceType] ?? record.serviceType;
  const covers = record.applicationSite?.name ?? record.project?.name ?? null;
  const productName = covers ? `${service}: ${covers}` : service;
  const metadata = { subscriptionReferenceId: record.id, clientRelationshipId: input.clientRelationshipId };
  const base = input.appUrl.replace(/\/+$/, "");

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: record.id,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: record.currency.toLowerCase(),
          unit_amount: record.amountCents!,
          recurring: { interval: record.billingInterval === "YEAR" ? "year" : "month" },
          product_data: { name: productName },
        },
      },
    ],
    subscription_data: {
      metadata,
      ...(record.description ? { description: record.description } : {}),
    },
    metadata,
    success_url: `${base}/portal/subscriptions?checkout={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/portal/subscriptions`,
  });

  const claimed = await prisma.subscriptionReference.updateMany({
    where: { id: record.id, stripeSubscriptionId: null, stripeCheckoutSessionId: previous },
    data: { stripeCheckoutSessionId: session.id },
  });
  if (claimed.count === 0) {
    // Another setup claimed the record first: this session must not stay payable.
    await stripe.checkout.sessions.expire(session.id);
    return { status: "busy" };
  }
  if (!session.url) return { status: "busy" };
  return { status: "redirect", url: session.url };
}

// ── Billing portal ───────────────────────────────────────────────────────────

/**
 * What the app's billing portal offers (owner rule, 2026-11-26): update the
 * card, see invoices, and cancel at any time. A cancellation takes effect at
 * the end of the paid period, with no proration: the client keeps the service
 * they paid for until then. Plan changes and customer details stay with the
 * admin.
 */
const PORTAL_FEATURES = {
  payment_method_update: { enabled: true },
  invoice_history: { enabled: true },
  subscription_cancel: {
    enabled: true,
    mode: "at_period_end",
    proration_behavior: "none",
  },
  subscription_update: { enabled: false },
  customer_update: { enabled: false },
} satisfies Stripe.BillingPortal.ConfigurationCreateParams.Features;

/**
 * The app's billing-portal configuration, found by metadata or created once.
 * A found one is brought up to `PORTAL_FEATURES` once per process, so a
 * change to the features reaches configurations made by older code.
 */
export async function ensurePortalConfiguration(stripe: Stripe): Promise<string> {
  if (cachedPortalConfigurationId) return cachedPortalConfigurationId;
  const existing = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const found = existing.data.find((config) => config.metadata?.app === PORTAL_CONFIG_METADATA.app);
  let id: string;
  if (found) {
    await stripe.billingPortal.configurations.update(found.id, { features: PORTAL_FEATURES });
    id = found.id;
  } else {
    id = (
      await stripe.billingPortal.configurations.create({
        business_profile: { headline: "Destin L Mincy billing" },
        features: PORTAL_FEATURES,
        metadata: { ...PORTAL_CONFIG_METADATA },
      })
    ).id;
  }
  cachedPortalConfigurationId = id;
  return id;
}

/**
 * A billing-portal URL for the relationship's Customer, or null without one.
 * With `cancelRecordId`, the portal opens straight on cancelling that
 * record's subscription, and returns to `returnUrl` when done. Null when the
 * record is not this relationship's or has no Stripe subscription.
 */
export async function openBillingPortal(
  stripe: Stripe,
  clientRelationshipId: string,
  returnUrl: string,
  cancelRecordId?: string,
): Promise<string | null> {
  const [relationship, cancelRecord] = await Promise.all([
    prisma.clientRelationship.findUnique({
      where: { id: clientRelationshipId },
      select: { stripeCustomerId: true },
    }),
    cancelRecordId
      ? prisma.subscriptionReference.findFirst({
          where: { id: cancelRecordId, clientRelationshipId },
          select: { stripeSubscriptionId: true },
        })
      : null,
  ]);
  if (!relationship?.stripeCustomerId) return null;
  const cancelSubscriptionId = cancelRecord?.stripeSubscriptionId ?? null;
  if (cancelRecordId && !cancelSubscriptionId) return null;

  const session = await stripe.billingPortal.sessions.create({
    customer: relationship.stripeCustomerId,
    return_url: returnUrl,
    configuration: await ensurePortalConfiguration(stripe),
    ...(cancelSubscriptionId
      ? {
          flow_data: {
            type: "subscription_cancel" as const,
            subscription_cancel: { subscription: cancelSubscriptionId },
            after_completion: { type: "redirect" as const, redirect: { return_url: returnUrl } },
          },
        }
      : {}),
  });
  return session.url;
}

/**
 * Re-reads a relationship's Stripe-billed subscriptions, except canceled
 * ones (final in Stripe). The portal runs it on the return from Stripe's
 * billing portal, where the client may have just canceled, so the page is
 * right before the webhook arrives.
 */
export async function syncRelationshipSubscriptions(
  stripe: Stripe,
  clientRelationshipId: string,
): Promise<void> {
  // Records synced in the last few seconds are skipped, so reloading the
  // return URL cannot turn into a stream of Stripe calls.
  const freshAfter = new Date(Date.now() - RESYNC_AFTER_MS);
  const records = await prisma.subscriptionReference.findMany({
    where: {
      clientRelationshipId,
      stripeSubscriptionId: { not: null },
      status: { not: "CANCELED" },
      OR: [{ stripeSyncedAt: null }, { stripeSyncedAt: { lt: freshAfter } }],
    },
    select: { stripeSubscriptionId: true },
  });
  await Promise.all(
    records.map((record) => syncStripeSubscription(stripe, record.stripeSubscriptionId!)),
  );
}

// ── Admin changes ────────────────────────────────────────────────────────────

/** Cancel at period end, or undo it ("Keep subscription"). */
export async function setCancelAtPeriodEnd(
  stripe: Stripe | null,
  clientRelationshipId: string,
  recordId: string,
  cancel: boolean,
): Promise<SyncResult | { status: "not-linked" }> {
  const record = await prisma.subscriptionReference.findFirst({
    where: { id: recordId, clientRelationshipId },
    select: { stripeSubscriptionId: true, amountCents: true },
  });
  if (!record) return { status: "no-record" };
  if (!record.stripeSubscriptionId) {
    if (record.amountCents != null) return { status: "not-linked" };
    // Legacy (billed by hand): the app's own flag is the cancellation.
    await prisma.subscriptionReference.update({
      where: { id: recordId },
      data: { cancelAtPeriodEnd: cancel },
    });
    return { status: "synced", recordId };
  }
  if (!stripe) throw new Error("STRIPE_SECRET_KEY is not set.");
  const id = record.stripeSubscriptionId;
  let params: Stripe.SubscriptionUpdateParams = { cancel_at_period_end: cancel };
  if (!cancel) {
    // A cancellation scheduled by date (`cancel_at` without the period-end
    // flag) is undone by clearing the date. One parameter is sent, never
    // both: Stripe treats them as two ways to set the same thing.
    const current = await stripe.subscriptions.retrieve(id);
    if (!current.cancel_at_period_end && current.cancel_at != null) params = { cancel_at: "" };
  }
  const subscription = await stripe.subscriptions.update(id, params);
  // Stamped once the update has returned: a sync that read Stripe before the
  // update has an earlier time, so it can never overwrite this result.
  return applyStripeSubscription(subscription as unknown as StripeSubscriptionLike, new Date());
}

export type DeleteResult =
  | { status: "deleted" }
  | { status: "not-found" }
  /** Stripe-billed and past Awaiting payment: cancel it instead. */
  | { status: "not-awaiting" }
  /** It has a Stripe subscription (or one was just paid for): cancel it instead. */
  | { status: "billing-started" };

/**
 * Deletes a record the client has not paid for yet (or a legacy record),
 * expiring its open Checkout Session first so it can no longer be paid. A
 * failed expire throws and nothing is deleted: the session may still be
 * payable.
 */
export async function deleteAwaitingSubscription(
  stripe: Stripe | null,
  clientRelationshipId: string,
  recordId: string,
): Promise<DeleteResult> {
  const record = await prisma.subscriptionReference.findFirst({
    where: { id: recordId, clientRelationshipId },
    select: {
      amountCents: true,
      status: true,
      stripeSubscriptionId: true,
      stripeCheckoutSessionId: true,
    },
  });
  if (!record) return { status: "not-found" };
  if (isStripeBilled(record) && record.status !== "AWAITING_PAYMENT") {
    return { status: "not-awaiting" };
  }
  if (record.stripeSubscriptionId) return { status: "billing-started" };

  if (record.stripeCheckoutSessionId) {
    if (!stripe) return { status: "billing-started" };
    const session = await stripe.checkout.sessions.retrieve(record.stripeCheckoutSessionId);
    if (session.status === "complete") {
      const subscriptionId = idOf(session.subscription);
      if (subscriptionId) await syncStripeSubscription(stripe, subscriptionId);
      return { status: "billing-started" };
    }
    if (session.status === "open") await stripe.checkout.sessions.expire(session.id);
  }

  // Only while the session read above is still the record's: a Set up payment
  // that started meanwhile has claimed a new session, which must not be left
  // payable with no record behind it.
  const deleted = await prisma.subscriptionReference.deleteMany({
    where: {
      id: recordId,
      clientRelationshipId,
      stripeSubscriptionId: null,
      stripeCheckoutSessionId: record.stripeCheckoutSessionId,
    },
  });
  return deleted.count === 1 ? { status: "deleted" } : { status: "billing-started" };
}

// ── Webhook ──────────────────────────────────────────────────────────────────

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

/**
 * Applies one verified Stripe event. The subscription is always re-read from
 * Stripe, so a late or out-of-order event cannot write stale state. Invoice
 * events are not handled: a paid or failed invoice changes the subscription,
 * which arrives as `customer.subscription.updated`.
 */
export async function handleStripeEvent(
  stripe: Stripe,
  event: { type: string; data: { object: unknown } },
): Promise<SyncResult | { status: "ignored" }> {
  const object = event.data.object as Record<string, unknown>;
  let subscriptionId: string | null = null;

  if (event.type === "checkout.session.completed") {
    if (object.mode !== "subscription") return { status: "ignored" };
    subscriptionId = idOf(object.subscription as string | { id: string } | null);
  } else if (SUBSCRIPTION_EVENTS.has(event.type)) {
    subscriptionId = typeof object.id === "string" ? object.id : null;
  } else {
    return { status: "ignored" };
  }

  if (!subscriptionId) return { status: "ignored" };
  try {
    return await syncStripeSubscription(stripe, subscriptionId);
  } catch (error: unknown) {
    console.error("Failed to sync Stripe subscription", subscriptionId, errorMessage(error));
    throw error;
  }
}

/**
 * A client cancels a legacy record (billed by hand, no Stripe side). It is
 * marked to end with the paid period; the admin is told and stops billing.
 * True when this call made the change (false when it was already canceling,
 * canceled, Stripe-billed, or not this relationship's).
 */
export async function cancelLegacySubscription(
  clientRelationshipId: string,
  recordId: string,
): Promise<boolean> {
  const changed = await prisma.subscriptionReference.updateMany({
    where: {
      id: recordId,
      clientRelationshipId,
      amountCents: null,
      stripeSubscriptionId: null,
      cancelAtPeriodEnd: false,
      status: { in: ["ACTIVE", "PAST_DUE", "PAUSED", "OVERRIDDEN"] },
    },
    data: { cancelAtPeriodEnd: true },
  });
  return changed.count === 1;
}
