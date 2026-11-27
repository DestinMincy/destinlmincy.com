import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageHead } from "@/components/admin/contracts/PageHead";
import { SERVICE_TYPE_LABEL } from "@/components/admin/contracts/format";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { isStripeBilled } from "@/lib/billing/subscription-state";
import { getRelationshipIdentity } from "@/lib/client-work/queries";
import { prisma } from "@/lib/db/client";
import { EditSubscriptionForm } from "./EditSubscriptionForm";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Edit subscription",
};

interface EditSubscriptionPageProps {
  params: Promise<{ id: string; subId: string }>;
}

export default async function EditSubscriptionPage({
  params,
}: EditSubscriptionPageProps) {
  await requireAdminForPage();

  const { id, subId } = await params;

  const [relationship, subscription] = await Promise.all([
    getRelationshipIdentity(id),
    prisma.subscriptionReference.findFirst({
      where: { id: subId, clientRelationshipId: id },
    }),
  ]);

  if (!relationship || !subscription) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;
  // Stripe-billed: its state comes from Stripe; the list has its actions.
  if (isStripeBilled(subscription)) redirect(`${base}/subscriptions`);
  const service = SERVICE_TYPE_LABEL[subscription.serviceType] ?? subscription.serviceType;

  return (
    <div className="ad-page">
      <PageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Subscriptions", href: `${base}/subscriptions` },
          { label: service },
          { label: "Edit" },
        ]}
        title="Edit subscription"
        sub={`${service}, ${relationship.name}`}
      />

      <div className="ac-formcol">
        <EditSubscriptionForm
          clientRelationshipId={id}
          subscriptionId={subId}
          serviceType={subscription.serviceType}
          defaultValues={{
            status: subscription.status,
            currentPeriodEndsAt: subscription.currentPeriodEndsAt
              ? subscription.currentPeriodEndsAt.toISOString().slice(0, 10)
              : "",
          }}
        />
      </div>
    </div>
  );
}
