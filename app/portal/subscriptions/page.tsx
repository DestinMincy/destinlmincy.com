import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { OpenBillingButton } from "@/components/portal/billing/OpenBillingButton";
import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { resolveSubscriptionDisplay } from "@/lib/billing/entitlements";
import { listPortalSubscriptionRows } from "@/lib/portal/queries";
import { site } from "@/lib/site";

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
  ACTIVE: "Active",
  PAST_DUE: "Past due",
  CANCELED: "Canceled",
  PAUSED: "Paused",
  OVERRIDDEN: "Admin override",
};

const SUBSCRIPTION_STATUS_PILL: Record<string, string> = {
  ACTIVE: "pill--ok",
  PAST_DUE: "pill--bad",
  CANCELED: "pill--neutral",
  PAUSED: "pill--neutral",
  OVERRIDDEN: "pill--blue",
};

// Shown only when access is not active, so the card never reads as live
// service without saying why.
const ACCESS_ENDED_NOTES: Record<string, string> = {
  PAID_PERIOD_ENDED: "Access has ended.",
  STATUS_INACTIVE: "This service is not active.",
};

const periodDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export default async function PortalSubscriptionsPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in?redirect_url=/portal");

  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership) return null;

  const subscriptions = await listPortalSubscriptionRows(
    membership.clientRelationshipId,
  );

  return (
    <div className="psub-page">
      <header>
        <h1 className="disp psub-title">Subscriptions</h1>
        <p className="psub-intro">Monthly services for what Destin built you.</p>
      </header>

      {subscriptions.length === 0 ? (
        <div className="panel psub-empty">
          <p>
            You don’t have any monthly services. If you’d like hosting or care
            for something Destin built,{" "}
            <a href={`mailto:${site.email}`}>ask about a plan</a>.
          </p>
        </div>
      ) : (
        <div className="psub-grid">
          {subscriptions.map((sub) => {
            // The relationship's record decides what is shown, the same
            // for every client user. The viewer's own Clerk plan is not
            // consulted: Clerk Billing is per user here, so it would read
            // differently for anyone who is not the payer.
            const access = resolveSubscriptionDisplay(sub);
            const pill = SUBSCRIPTION_STATUS_PILL[sub.status] ?? "pill--neutral";
            const label = SUBSCRIPTION_STATUS_LABELS[sub.status] ?? sub.status;
            const serviceLabel =
              SERVICE_TYPE_LABELS[sub.serviceType] ?? sub.serviceType;
            const description = serviceDescription(
              sub.serviceType,
              sub.coversName,
            );
            const pastDue = sub.status === "PAST_DUE";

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
                {description ? (
                  <p className="psub-card__desc">{description}</p>
                ) : null}

                {pastDue ? (
                  <>
                    {/* The decline date is not stored, so the board's
                        "on <date>" clause is left out. */}
                    <p className="psub-alert">
                      Your card was declined. Update it to keep{" "}
                      {serviceLabel.toLowerCase()} running.
                    </p>
                    <OpenBillingButton className="btn btn--sm btn--primary">
                      Update card
                    </OpenBillingButton>
                  </>
                ) : (
                  <>
                    <dl className="psub-dl">
                      {sub.currentPeriodEndsAt ? (
                        <>
                          <dt>
                            {sub.status === "CANCELED"
                              ? "Access until"
                              : "Renews"}
                          </dt>
                          <dd className="tab">
                            {periodDateFormatter.format(
                              sub.currentPeriodEndsAt,
                            )}
                          </dd>
                        </>
                      ) : null}
                      <dt>Billed</dt>
                      <dd>Monthly, through Clerk Billing</dd>
                    </dl>
                    {access.active ? null : (
                      <p className="notice notice--info">
                        {ACCESS_ENDED_NOTES[access.reason] ??
                          "This service is not active."}
                      </p>
                    )}
                    <OpenBillingButton className="btn btn--sm btn--secondary">
                      Manage billing
                    </OpenBillingButton>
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
