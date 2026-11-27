import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import {
  formatSubscriptionPrice,
  isStripeBilled,
  resolveSubscriptionDisplay,
} from "@/lib/billing/subscription-state";
import {
  getStripe,
  syncCheckoutReturn,
  syncRelationshipSubscriptions,
} from "@/lib/billing/subscriptions";
import { listPortalSubscriptionRows } from "@/lib/portal/queries";
import { site } from "@/lib/site";

import {
  cancelSubscriptionAction,
  openBillingPortalAction,
  startSubscriptionCheckoutAction,
} from "./actions";

import "@/app/styles/portal-b.css";

export const metadata: Metadata = {
  title: "Subscriptions",
};

const SERVICE_TYPE_LABELS: Record<string, string> = {
  HOSTING: "Hosting",
  MAINTENANCE: "Maintenance",
};

function serviceDescription(serviceType: string, coversName: string | null) {
  if (serviceType === "HOSTING") {
    return coversName
      ? `Hosting, backups and updates for ${coversName}.`
      : "Hosting, backups and updates.";
  }
  if (serviceType === "MAINTENANCE") return "Small fixes and changes each month.";
  return null;
}

const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  AWAITING_PAYMENT: "Set up payment",
  ACTIVE: "Active",
  PAST_DUE: "Past due",
  CANCELED: "Canceled",
  PAUSED: "Paused",
  OVERRIDDEN: "Admin override",
};

const SUBSCRIPTION_STATUS_PILL: Record<string, string> = {
  AWAITING_PAYMENT: "pill--gold",
  ACTIVE: "pill--ok",
  PAST_DUE: "pill--bad",
  CANCELED: "pill--neutral",
  PAUSED: "pill--neutral",
  OVERRIDDEN: "pill--blue",
};

const INTERVAL_BILLED: Record<string, string> = {
  MONTH: "Monthly",
  YEAR: "Yearly",
};

// Shown only when the service is not running, so a card never reads as live
// service without saying why.
const NOT_RUNNING_NOTES: Record<string, string> = {
  PAID_PERIOD_ENDED: "Access has ended.",
  STATUS_INACTIVE: "This service is not active.",
};

/** The one-line result of a billing redirect (`?billing=`). */
const BILLING_NOTICES: Record<string, { tone: "info" | "bad"; text: string }> = {
  "already-set-up": { tone: "info", text: "Payment is already set up for that subscription." },
  "not-found": { tone: "bad", text: "That subscription can’t be set up. Ask Destin." },
  busy: { tone: "info", text: "Another setup just started. Try again in a moment." },
  unavailable: { tone: "bad", text: "Online payment isn’t available right now. Ask Destin." },
  error: { tone: "bad", text: "Stripe didn’t respond. Try again in a moment." },
};

const periodDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

interface PortalSubscriptionsPageProps {
  searchParams: Promise<{ checkout?: string | string[]; billing?: string | string[] }>;
}

export default async function PortalSubscriptionsPage({
  searchParams,
}: PortalSubscriptionsPageProps) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in?redirect_url=/portal");

  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership) return null;

  const params = await searchParams;
  const checkout = typeof params.checkout === "string" ? params.checkout : null;
  const billing =
    typeof params.billing === "string" ? BILLING_NOTICES[params.billing] : undefined;

  // Back from Stripe Checkout or the billing portal (where the client may
  // have canceled): sync now so the page is right before the webhook
  // arrives. A failure here only delays it; the webhook still syncs.
  let justSetUp = false;
  const stripe = getStripe();
  if (stripe && (checkout || params.billing === "updated")) {
    try {
      if (checkout) {
        const result = await syncCheckoutReturn(stripe, checkout, membership.clientRelationshipId);
        justSetUp = result.status === "synced";
      } else {
        await syncRelationshipSubscriptions(stripe, membership.clientRelationshipId);
      }
    } catch (error: unknown) {
      console.error(
        "Failed to sync after returning from Stripe",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  const subscriptions = await listPortalSubscriptionRows(membership.clientRelationshipId);

  return (
    <div className="psub-page">
      <header>
        <h1 className="disp psub-title">Subscriptions</h1>
        <p className="psub-intro">Ongoing services for what Destin built you.</p>
      </header>

      {justSetUp ? (
        <p className="notice notice--ok" role="status">
          Payment is set up. Thank you. Your card is charged automatically each period.
        </p>
      ) : null}
      {billing ? (
        <p className={`notice notice--${billing.tone}`} role="status">
          {billing.text}
        </p>
      ) : null}

      {subscriptions.length === 0 ? (
        <div className="panel psub-empty">
          <p>
            You don’t have any ongoing services. If you’d like hosting or care
            for something Destin built,{" "}
            <a href={`mailto:${site.email}`}>ask about a plan</a>.
          </p>
        </div>
      ) : (
        <div className="psub-grid">
          {subscriptions.map((sub) => {
            // The relationship's record decides what is shown, the same for
            // every client user of the relationship.
            const display = resolveSubscriptionDisplay(sub);
            const pill = SUBSCRIPTION_STATUS_PILL[sub.status] ?? "pill--neutral";
            const label =
              display.reason === "ENDING"
                ? "Ending"
                : (SUBSCRIPTION_STATUS_LABELS[sub.status] ?? sub.status);
            const serviceLabel = SERVICE_TYPE_LABELS[sub.serviceType] ?? sub.serviceType;
            const description = serviceDescription(sub.serviceType, sub.coversName);
            const stripeBilled = isStripeBilled(sub);
            const price = formatSubscriptionPrice(sub);
            const periodEnd = sub.currentPeriodEndsAt
              ? periodDateFormatter.format(sub.currentPeriodEndsAt)
              : null;

            return (
              <section
                key={sub.id}
                className="panel psub-card"
                aria-labelledby={`psub-${sub.id}`}
              >
                <div className="psub-card__head">
                  <h2 id={`psub-${sub.id}`} className="psub-card__title">
                    {serviceLabel}
                  </h2>
                  <span className={`pill ${pill}`}>{label}</span>
                </div>
                {description ? <p className="psub-card__desc">{description}</p> : null}
                {sub.description ? <p className="psub-card__desc">{sub.description}</p> : null}

                {sub.status === "AWAITING_PAYMENT" ? (
                  <>
                    <dl className="psub-dl">
                      <dt>Price</dt>
                      <dd className="tab">{price}</dd>
                      <dt>Billed</dt>
                      <dd>
                        {INTERVAL_BILLED[sub.billingInterval ?? "MONTH"]}, to your card automatically
                      </dd>
                    </dl>
                    <form action={startSubscriptionCheckoutAction.bind(null, sub.id)}>
                      <button className="btn btn--sm btn--primary" type="submit">
                        Set up payment
                      </button>
                    </form>
                    <p className="psub-card__desc">
                      You’ll enter your card on Stripe’s secure page.
                    </p>
                  </>
                ) : sub.status === "PAST_DUE" ? (
                  <>
                    <p className="psub-alert">
                      Your card was declined. Update it to keep{" "}
                      {serviceLabel.toLowerCase()} running.
                    </p>
                    {stripeBilled ? (
                      <form action={openBillingPortalAction}>
                        <button className="btn btn--sm btn--primary" type="submit">
                          Update card
                        </button>
                      </form>
                    ) : null}
                  </>
                ) : (
                  <>
                    <dl className="psub-dl">
                      {periodEnd ? (
                        <>
                          <dt>
                            {sub.status === "CANCELED"
                              ? "Access until"
                              : display.reason === "ENDING"
                                ? "Ends"
                                : "Renews"}
                          </dt>
                          <dd className="tab">{periodEnd}</dd>
                        </>
                      ) : null}
                      <dt>Billed</dt>
                      <dd>
                        {price && stripeBilled ? `${price}, by card` : "As arranged with Destin"}
                      </dd>
                    </dl>
                    {display.active ? null : (
                      <p className="notice notice--info">
                        {NOT_RUNNING_NOTES[display.reason] ?? "This service is not active."}
                      </p>
                    )}
                    {display.reason === "ENDING" && periodEnd ? (
                      <p className="notice notice--info">
                        Canceled. {serviceLabel} continues until {periodEnd}, and you won’t be
                        charged again.
                      </p>
                    ) : null}
                    {stripeBilled && sub.status !== "CANCELED" ? (
                      <div className="psub-actions">
                        <form action={openBillingPortalAction}>
                          <button className="btn btn--sm btn--secondary" type="submit">
                            Manage billing
                          </button>
                        </form>
                        {sub.status === "ACTIVE" && display.reason !== "ENDING" ? (
                          <form action={cancelSubscriptionAction.bind(null, sub.id)}>
                            <button className="btn btn--sm btn--quiet" type="submit">
                              Cancel subscription
                            </button>
                          </form>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
