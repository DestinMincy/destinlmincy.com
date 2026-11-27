import { formatInstantDay } from "@/lib/dates/calendar";
import type {
  SubscriptionInterval,
  SubscriptionReferenceStatus,
} from "@/lib/generated/prisma/enums";

/**
 * Pure Stripe subscription rules (Unit 18, `context/specs/18-stripe-subscriptions.md`):
 * how a Stripe subscription maps onto the app's record, and what the admin and
 * portal show for a record. No Stripe or database access, so every rule is
 * unit tested.
 */

/** The parts of a Stripe subscription the app reads. */
export interface StripeSubscriptionLike {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  cancel_at: number | null;
  items: { data: { current_period_end: number }[] };
  metadata: Record<string, string> | null;
}

export function recordStatusForStripe(status: string): SubscriptionReferenceStatus {
  switch (status) {
    case "active":
    case "trialing":
      return "ACTIVE";
    case "past_due":
    case "unpaid":
      return "PAST_DUE";
    case "paused":
      return "PAUSED";
    case "canceled":
    case "incomplete_expired":
      return "CANCELED";
    default:
      // "incomplete": the first payment has not gone through yet. An unknown
      // future status is treated the same way: it never reads as paid.
      return "AWAITING_PAYMENT";
  }
}

/**
 * The paid period end. API 2026-11-18 keeps `current_period_end` on each item;
 * the subscription's own period is the latest of them.
 */
export function periodEndFromStripe(subscription: StripeSubscriptionLike): Date | null {
  const ends = subscription.items.data
    .map((item) => item.current_period_end)
    .filter((value) => Number.isFinite(value) && value > 0);
  return ends.length ? new Date(Math.max(...ends) * 1000) : null;
}

/** The fields a sync writes, all read from Stripe's copy. */
export function recordFieldsFromStripe(subscription: StripeSubscriptionLike) {
  return {
    status: recordStatusForStripe(subscription.status),
    currentPeriodEndsAt: periodEndFromStripe(subscription),
    cancelAtPeriodEnd: subscription.cancel_at_period_end || subscription.cancel_at != null,
  };
}

/** A record with an amount was created for Stripe billing; one without is legacy. */
export function isStripeBilled(record: { amountCents: number | null }): boolean {
  return record.amountCents != null;
}

/** The one name of each service, for the admin, the portal and Stripe. */
export const SERVICE_LABEL: Record<string, string> = {
  HOSTING: "Hosting",
  MAINTENANCE: "Maintenance",
};

/**
 * The admin Billing column for a record with a period end: "Renews Oct 4".
 * The date is the day the period ends in the business zone. Null without a
 * period end.
 */
export function subscriptionPeriodLine(sub: {
  status: string;
  currentPeriodEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
}): string | null {
  if (!sub.currentPeriodEndsAt) return null;
  const date = formatInstantDay(sub.currentPeriodEndsAt);
  if (sub.status === "CANCELED") return `Ended ${date}`;
  if (sub.cancelAtPeriodEnd) return `Ends ${date}`;
  if (sub.status === "ACTIVE") return `Renews ${date}`;
  return `Period ends ${date}`;
}

/** How a caught error is logged: its message, never the whole object. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const INTERVAL_WORD: Record<SubscriptionInterval, string> = {
  MONTH: "monthly",
  YEAR: "yearly",
};

export const INTERVAL_PER: Record<SubscriptionInterval, string> = {
  MONTH: "month",
  YEAR: "year",
};

/** "$45.00 a month". Null for a legacy record. */
export function formatSubscriptionPrice(record: {
  amountCents: number | null;
  currency: string;
  billingInterval: SubscriptionInterval | null;
}): string | null {
  if (record.amountCents == null || !record.billingInterval) return null;
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: record.currency || "USD",
  }).format(record.amountCents / 100);
  return `${amount} a ${INTERVAL_PER[record.billingInterval]}`;
}

export type SubscriptionDisplayReason =
  /** Created by the admin; the client has not set up payment yet. */
  | "AWAITING_PAYMENT"
  /** Paid and renewing. */
  | "ACTIVE"
  /** Paid, and set to end when the period ends. */
  | "ENDING"
  /** Admin override on a legacy record. */
  | "ADMIN_OVERRIDE"
  /** Canceled, still inside the paid period. */
  | "PAID_PERIOD_REMAINING"
  /** Canceled and past the paid period, or no period recorded. */
  | "PAID_PERIOD_ENDED"
  /** Past due or paused. */
  | "STATUS_INACTIVE";

export interface SubscriptionDisplay {
  /** Whether the service reads as running right now. Nothing is gated on it. */
  active: boolean;
  reason: SubscriptionDisplayReason;
}

/**
 * What the admin and portal show for a record. Subscriptions are display only
 * (Unit 10 decision, kept in Unit 18): nothing in the app is gated on this.
 * Every client user of a relationship sees the same state, because it is the
 * relationship's record, not the viewer's.
 */
export function resolveSubscriptionDisplay(
  record: {
    status: string;
    currentPeriodEndsAt: Date | null;
    cancelAtPeriodEnd?: boolean;
  },
  now: Date = new Date(),
): SubscriptionDisplay {
  switch (record.status) {
    case "AWAITING_PAYMENT":
      return { active: false, reason: "AWAITING_PAYMENT" };
    case "ACTIVE":
    case "OVERRIDDEN": {
      if (!record.cancelAtPeriodEnd) {
        return { active: true, reason: record.status === "ACTIVE" ? "ACTIVE" : "ADMIN_OVERRIDE" };
      }
      // A legacy record canceled by the client keeps its status (no Stripe
      // moves it to CANCELED), so its period end decides when it has ended.
      const endsAt = record.currentPeriodEndsAt;
      return endsAt && now.getTime() >= endsAt.getTime()
        ? { active: false, reason: "PAID_PERIOD_ENDED" }
        : { active: true, reason: "ENDING" };
    }
    case "CANCELED": {
      const endsAt = record.currentPeriodEndsAt;
      return endsAt && now.getTime() < endsAt.getTime()
        ? { active: true, reason: "PAID_PERIOD_REMAINING" }
        : { active: false, reason: "PAID_PERIOD_ENDED" };
    }
    default:
      return { active: false, reason: "STATUS_INACTIVE" };
  }
}

/**
 * Admin amount input: dollars with at most two decimals, over zero, up to
 * Stripe's $999,999.99 maximum.
 */
export function parseSubscriptionAmount(input: string): number | null {
  const text = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents > 0 ? cents : null;
}

/**
 * How a client cancels a record (owner rule: a client can always cancel; it
 * ends with the paid period). Null when there is nothing to cancel: already
 * canceled or canceling, or not set up yet (Awaiting payment: no service
 * runs and nothing is charged until the client sets up payment).
 * - "stripe": Stripe's billing portal, on that subscription's cancel step.
 * - "direct": a legacy record billed by hand; the app records it and tells
 *   the admin, who stops billing.
 */
export function clientCancelRoute(record: {
  status: string;
  amountCents: number | null;
  stripeSubscriptionId?: string | null;
  cancelAtPeriodEnd: boolean;
}): "stripe" | "direct" | null {
  if (record.cancelAtPeriodEnd) return null;
  if (record.status === "CANCELED" || record.status === "AWAITING_PAYMENT") return null;
  if (record.stripeSubscriptionId) return "stripe";
  return record.amountCents == null ? "direct" : null;
}
