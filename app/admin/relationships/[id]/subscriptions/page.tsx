import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import { SubscriptionRowActions } from "@/components/admin/billing/SubscriptionRowActions";
import {
  SERVICE_TYPE_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  SUBSCRIPTION_STATUS_PILL,
  shortDate,
} from "@/components/admin/contracts/format";
import { getRelationshipHead } from "@/components/admin/contracts/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { formatSubscriptionPrice, isStripeBilled } from "@/lib/billing/subscription-state";
import { prisma } from "@/lib/db/client";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Subscriptions",
};

interface SubscriptionsPageProps {
  params: Promise<{ id: string }>;
}

/** What the date column says for a row, by its state. */
function periodLine(sub: {
  status: string;
  currentPeriodEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
}): string | null {
  if (sub.status === "AWAITING_PAYMENT") return "Waiting for the client to set up payment";
  if (!sub.currentPeriodEndsAt) return null;
  const date = shortDate.format(sub.currentPeriodEndsAt);
  if (sub.status === "CANCELED") return `Ended ${date}`;
  if (sub.cancelAtPeriodEnd) return `Ends ${date}`;
  if (sub.status === "ACTIVE") return `Renews ${date}`;
  return `Period ends ${date}`;
}

export default async function AdminSubscriptionsPage({ params }: SubscriptionsPageProps) {
  await requireAdminForPage();

  const { id } = await params;

  const [relationship, subscriptions] = await Promise.all([
    getRelationshipHead(id),
    prisma.subscriptionReference.findMany({
      where: { clientRelationshipId: id },
      orderBy: { createdAt: "desc" },
      include: {
        applicationSite: { select: { name: true } },
        project: { select: { name: true } },
      },
    }),
  ]);

  if (!relationship) {
    notFound();
  }

  const base = `/admin/relationships/${id}/subscriptions`;

  return (
    <div className="ad-page">
      <RelationshipHeader relationship={relationship} tab="subscriptions" />

      <section className="panel panel--clip" aria-labelledby="subs-heading">
        <div className="panel__head">
          <h2 className="panel__title" id="subs-heading">
            Subscriptions
          </h2>
          <Link className="btn btn--sm btn--primary" href={`${base}/new`}>
            New subscription
          </Link>
        </div>

        {subscriptions.length === 0 ? (
          <p className="ad-empty">
            No subscriptions yet. Add one to bill hosting or maintenance through Stripe.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Price</th>
                <th scope="col">Status</th>
                <th scope="col">Billing</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((sub) => {
                const service = SERVICE_TYPE_LABEL[sub.serviceType] ?? sub.serviceType;
                const linked = sub.applicationSite?.name ?? sub.project?.name ?? null;
                const price = formatSubscriptionPrice(sub);
                const line = periodLine(sub);
                const kind = !isStripeBilled(sub)
                  ? "legacy"
                  : sub.stripeSubscriptionId
                    ? "stripe"
                    : "awaiting";
                return (
                  <tr key={sub.id}>
                    <td data-label="Service">
                      <span>
                        <span className="ac-strong">{service}</span>
                        {linked ? <span className="lbl asub-linked">{linked}</span> : null}
                        {sub.description ? <span className="lbl asub-linked">{sub.description}</span> : null}
                      </span>
                    </td>
                    <td data-label="Price">
                      {price ? (
                        <span className="tab asub-price">{price}</span>
                      ) : (
                        <span className="ac-none">Not billed here</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${SUBSCRIPTION_STATUS_PILL[sub.status]}`}>
                        {SUBSCRIPTION_STATUS_LABEL[sub.status]}
                      </span>
                    </td>
                    <td data-label="Billing">
                      {line ? <span className="tab">{line}</span> : <span className="ac-none">Not set</span>}
                    </td>
                    <td data-label="">
                      <SubscriptionRowActions
                        clientRelationshipId={id}
                        subscriptionId={sub.id}
                        kind={kind}
                        cancelAtPeriodEnd={sub.cancelAtPeriodEnd}
                        canceled={sub.status === "CANCELED"}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
