import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import {
  SERVICE_TYPE_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  SUBSCRIPTION_STATUS_PILL,
  shortDate,
} from "@/components/admin/contracts/format";
import { getRelationshipHead } from "@/components/admin/contracts/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { prisma } from "@/lib/db/client";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Subscriptions",
};

interface SubscriptionsPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminSubscriptionsPage({
  params,
}: SubscriptionsPageProps) {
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
            No subscriptions yet. Add one to track hosting or maintenance
            service access.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Status</th>
                <th scope="col">Clerk subscription</th>
                <th scope="col">Entitlement</th>
                <th scope="col">Period ends</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((sub) => {
                const service = SERVICE_TYPE_LABEL[sub.serviceType] ?? sub.serviceType;
                const linked = sub.applicationSite?.name ?? sub.project?.name ?? null;
                return (
                  <tr key={sub.id}>
                    <td data-label="Service">
                      <span>
                        <Link className="ac-strong" href={`${base}/${sub.id}/edit`}>
                          {service}
                        </Link>
                        {linked ? <span className="lbl asub-linked">{linked}</span> : null}
                      </span>
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${SUBSCRIPTION_STATUS_PILL[sub.status]}`}>
                        {SUBSCRIPTION_STATUS_LABEL[sub.status]}
                      </span>
                    </td>
                    <td data-label="Clerk subscription">
                      {sub.clerkSubscriptionId ? (
                        <code className="ac-code ac-trunc" title={sub.clerkSubscriptionId}>
                          {sub.clerkSubscriptionId}
                        </code>
                      ) : (
                        <span className="ac-none">None</span>
                      )}
                    </td>
                    <td data-label="Entitlement">
                      {sub.entitlementKey ? (
                        <code className="ac-code">{sub.entitlementKey}</code>
                      ) : (
                        <span className="ac-none">None</span>
                      )}
                    </td>
                    <td data-label="Period ends">
                      {sub.currentPeriodEndsAt ? (
                        <span className="tab">{shortDate.format(sub.currentPeriodEndsAt)}</span>
                      ) : (
                        <span className="ac-none">Not set</span>
                      )}
                    </td>
                    <td data-label="">
                      <Link className="btn btn--sm btn--quiet" href={`${base}/${sub.id}/edit`}>
                        Edit
                      </Link>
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
