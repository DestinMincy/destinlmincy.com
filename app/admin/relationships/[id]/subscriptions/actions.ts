"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAdminUser } from "@/lib/auth/require-admin";
import { isStripeBilled, parseSubscriptionAmount } from "@/lib/billing/subscription-state";
import {
  deleteAwaitingSubscription,
  getStripe,
  setCancelAtPeriodEnd,
  syncSubscriptionRecord,
} from "@/lib/billing/subscriptions";
import { prisma } from "@/lib/db/client";
import {
  SubscriptionReferenceStatus,
  type SubscriptionInterval,
  type SubscriptionServiceType,
} from "@/lib/generated/prisma/enums";
import { queueNotification } from "@/lib/notifications/dispatch";
import { notifySubscriptionReady } from "@/lib/notifications/events";

function subPath(clientRelationshipId: string) {
  return `/admin/relationships/${clientRelationshipId}/subscriptions`;
}

function revalidateSubscriptions(clientRelationshipId: string) {
  revalidatePath(subPath(clientRelationshipId));
  revalidatePath("/admin/subscriptions");
  revalidatePath("/portal/subscriptions");
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface SubscriptionFormState {
  status: "idle" | "error";
  errors: {
    serviceType?: string;
    amount?: string;
    billingInterval?: string;
    description?: string;
    link?: string;
    status?: string;
    currentPeriodEndsAt?: string;
  };
  formError?: string;
  /**
   * What was submitted, returned with an error: React resets a form after
   * its action, so the fields read these back as their defaults.
   */
  values?: Record<string, string>;
}

export interface SubscriptionRowState {
  status: "idle" | "error" | "done";
  message?: string;
}

const NOT_AUTHORIZED = "Not authorized.";
const VALID_SERVICE_TYPES = ["HOSTING", "MAINTENANCE"];
const VALID_INTERVALS = ["MONTH", "YEAR"];
const VALID_STATUSES = Object.values(SubscriptionReferenceStatus);
const MAX_DESCRIPTION = 200;

function field(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

/**
 * Unit 18: a new subscription is billed through Stripe. It is saved as
 * Awaiting payment and the client is emailed to set up payment; nothing is
 * sent to Stripe until they do.
 */
export async function createSubscriptionAction(
  clientRelationshipId: string,
  _prevState: SubscriptionFormState,
  formData: FormData,
): Promise<SubscriptionFormState> {
  const admin = await getAdminUser();
  if (!admin) {
    return { status: "error", errors: {}, formError: NOT_AUTHORIZED };
  }

  const serviceType = field(formData, "serviceType");
  const billingInterval = field(formData, "billingInterval");
  const description = field(formData, "description");
  const amountCents = parseSubscriptionAmount(field(formData, "amount"));
  // "site:<id>" or "project:<id>", from one select.
  const [linkKind, linkId] = field(formData, "covers").split(":");
  const values = Object.fromEntries(
    ["serviceType", "amount", "billingInterval", "description", "covers"].map((name) => [
      name,
      field(formData, name),
    ]),
  );

  const errors: SubscriptionFormState["errors"] = {};
  if (!VALID_SERVICE_TYPES.includes(serviceType)) errors.serviceType = "Pick a service.";
  if (amountCents === null) errors.amount = "Enter an amount over zero, like 45 or 45.00.";
  if (!VALID_INTERVALS.includes(billingInterval)) errors.billingInterval = "Pick monthly or yearly.";
  if (description.length > MAX_DESCRIPTION) {
    errors.description = `Keep it under ${MAX_DESCRIPTION} characters.`;
  }
  if (Object.keys(errors).length > 0) return { status: "error", errors, values };

  const [relationship, site, project] = await Promise.all([
    prisma.clientRelationship.findUnique({
      where: { id: clientRelationshipId },
      select: { id: true },
    }),
    linkKind === "site" && linkId
      ? prisma.applicationSite.findFirst({
          where: { id: linkId, clientRelationshipId },
          select: { id: true },
        })
      : null,
    linkKind === "project" && linkId
      ? prisma.project.findFirst({ where: { id: linkId, clientRelationshipId }, select: { id: true } })
      : null,
  ]);
  if (!relationship) {
    return { status: "error", errors: {}, formError: "That relationship no longer exists.", values };
  }
  if (linkId && !site && !project) {
    return { status: "error", errors: { link: "Pick a site or project of this client." }, values };
  }

  let createdId: string;
  try {
    const created = await prisma.subscriptionReference.create({
      data: {
        clientRelationshipId,
        serviceType: serviceType as SubscriptionServiceType,
        status: "AWAITING_PAYMENT",
        description: description || null,
        amountCents,
        currency: "USD",
        billingInterval: billingInterval as SubscriptionInterval,
        applicationSiteId: site?.id ?? null,
        projectId: project?.id ?? null,
      },
      select: { id: true },
    });
    createdId = created.id;
  } catch (error: unknown) {
    console.error("Failed to create subscription", message(error));
    return { status: "error", errors: {}, formError: "Something went wrong. Try again.", values };
  }

  queueNotification("subscription ready to set up", () =>
    notifySubscriptionReady(clientRelationshipId, createdId),
  );

  revalidateSubscriptions(clientRelationshipId);
  redirect(subPath(clientRelationshipId));
}

/**
 * Legacy (hand-entered, pre-Unit 18) records only: their status and period are
 * typed in. A Stripe-billed record's state comes from Stripe and is refused.
 */
export async function updateSubscriptionAction(
  clientRelationshipId: string,
  subscriptionId: string,
  _prevState: SubscriptionFormState,
  formData: FormData,
): Promise<SubscriptionFormState> {
  const admin = await getAdminUser();
  if (!admin) {
    return { status: "error", errors: {}, formError: NOT_AUTHORIZED };
  }

  const statusRaw = field(formData, "status") || "ACTIVE";
  const periodEndsAtRaw = field(formData, "currentPeriodEndsAt");

  if (
    !VALID_STATUSES.includes(statusRaw as SubscriptionReferenceStatus) ||
    statusRaw === "AWAITING_PAYMENT"
  ) {
    return { status: "error", errors: { status: "Invalid subscription status." } };
  }
  const status = statusRaw as SubscriptionReferenceStatus;

  let currentPeriodEndsAt: Date | null = null;
  if (periodEndsAtRaw) {
    const parsed = new Date(periodEndsAtRaw);
    if (isNaN(parsed.getTime())) {
      return { status: "error", errors: { currentPeriodEndsAt: "Invalid date for period end." } };
    }
    currentPeriodEndsAt = parsed;
  }

  try {
    const result = await prisma.subscriptionReference.updateMany({
      where: { id: subscriptionId, clientRelationshipId, amountCents: null },
      data: { status, currentPeriodEndsAt },
    });
    if (result.count === 0) {
      return {
        status: "error",
        errors: {},
        formError: "This subscription is billed through Stripe, or no longer exists.",
      };
    }
  } catch (error: unknown) {
    console.error("Failed to update subscription", message(error));
    return { status: "error", errors: {}, formError: "Something went wrong. Try again." };
  }

  revalidateSubscriptions(clientRelationshipId);
  redirect(subPath(clientRelationshipId));
}

const STRIPE_NOT_SET_UP = "Stripe isn’t set up: STRIPE_SECRET_KEY is missing.";
const STRIPE_FAILED = "Stripe didn’t respond. Try again in a moment.";

/** Re-reads the record's subscription from Stripe. */
export async function syncSubscriptionAction(
  clientRelationshipId: string,
  subscriptionId: string,
  _prevState: SubscriptionRowState,
): Promise<SubscriptionRowState> {
  if (!(await getAdminUser())) return { status: "error", message: NOT_AUTHORIZED };
  const stripe = getStripe();
  if (!stripe) return { status: "error", message: STRIPE_NOT_SET_UP };

  try {
    const result = await syncSubscriptionRecord(stripe, clientRelationshipId, subscriptionId);
    revalidateSubscriptions(clientRelationshipId);
    switch (result.status) {
      case "synced":
        return { status: "done", message: "Up to date with Stripe." };
      case "not-linked":
        return { status: "done", message: "The client hasn’t set up payment yet." };
      case "mismatch":
        return { status: "error", message: "Stripe has a different subscription for this record. Check Stripe." };
      default:
        return { status: "error", message: "Stripe has no subscription for this record." };
    }
  } catch (error: unknown) {
    console.error("Failed to sync subscription", message(error));
    return { status: "error", message: STRIPE_FAILED };
  }
}

/** Cancel at period end (`cancel` true), or keep the subscription (false). */
export async function setCancelAtPeriodEndAction(
  clientRelationshipId: string,
  subscriptionId: string,
  cancel: boolean,
  _prevState: SubscriptionRowState,
): Promise<SubscriptionRowState> {
  if (!(await getAdminUser())) return { status: "error", message: NOT_AUTHORIZED };
  // Legacy records need no Stripe; a Stripe-billed one fails below without it.
  const stripe = getStripe();

  try {
    const result = await setCancelAtPeriodEnd(stripe, clientRelationshipId, subscriptionId, cancel);
    revalidateSubscriptions(clientRelationshipId);
    if (result.status === "synced") {
      return {
        status: "done",
        message: cancel ? "It ends when the paid period ends." : "It renews as before.",
      };
    }
    return { status: "error", message: "This subscription isn’t billed through Stripe yet." };
  } catch (error: unknown) {
    console.error("Failed to change subscription cancellation", message(error));
    return { status: "error", message: STRIPE_FAILED };
  }
}

/**
 * Deletes a subscription before billing starts (Awaiting payment), or a
 * legacy record. A Stripe-billed one is canceled instead.
 */
export async function deleteSubscriptionAction(
  clientRelationshipId: string,
  subscriptionId: string,
  _prevState: SubscriptionRowState,
): Promise<SubscriptionRowState> {
  if (!(await getAdminUser())) return { status: "error", message: NOT_AUTHORIZED };

  const record = await prisma.subscriptionReference.findFirst({
    where: { id: subscriptionId, clientRelationshipId },
    select: { amountCents: true, status: true },
  });
  if (!record) return { status: "error", message: "That subscription no longer exists." };
  if (isStripeBilled(record) && record.status !== "AWAITING_PAYMENT") {
    return { status: "error", message: "Billing has started. Cancel it instead." };
  }

  try {
    const result = await deleteAwaitingSubscription(getStripe(), clientRelationshipId, subscriptionId);
    revalidateSubscriptions(clientRelationshipId);
    if (result.status === "deleted") return { status: "done", message: "Deleted." };
    if (result.status === "billing-started") {
      return { status: "error", message: "The client just set up payment. Cancel it instead." };
    }
    return { status: "error", message: "That subscription no longer exists." };
  } catch (error: unknown) {
    console.error("Failed to delete subscription", message(error));
    return { status: "error", message: STRIPE_FAILED };
  }
}
