import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MilestoneForm } from "@/components/admin/MilestoneForm";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { gateWithAmount } from "@/components/admin/work/format";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getProject, getRelationshipIdentity } from "@/lib/client-work/queries";
import { createMilestoneAction } from "@/lib/milestones/actions";
import { EMPTY_MILESTONE_FORM_VALUES } from "@/lib/milestones/types";
import { listPaymentGates } from "@/lib/payment-gates/queries";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Add milestone",
};

interface NewMilestonePageProps {
  params: Promise<{ id: string; projectId: string }>;
}

export default async function NewMilestonePage({
  params,
}: NewMilestonePageProps) {
  await requireAdminForPage();

  const { id, projectId } = await params;
  const [relationship, project, allPaymentGates] = await Promise.all([
    getRelationshipIdentity(id),
    getProject(id, projectId),
    listPaymentGates(id),
  ]);

  if (!relationship || !project) {
    notFound();
  }

  const paymentGates = allPaymentGates.map((g) => ({
    id: g.id,
    label: gateWithAmount(g.label, formatPaymentGateAmount(g.amount, g.currency)),
  }));

  const base = `/admin/relationships/${id}`;
  const projectHref = `${base}/projects/${projectId}`;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: project.name, href: projectHref },
          { label: "Milestones", href: `${projectHref}/milestones` },
          { label: "Add milestone" },
        ]}
        title="Add milestone"
      />

      <div className="aw-form-wrap">
        <MilestoneForm
          action={createMilestoneAction.bind(null, id, projectId)}
          initialValues={EMPTY_MILESTONE_FORM_VALUES}
          paymentGates={paymentGates}
          submitLabel="Save milestone"
          cancelHref={`${projectHref}/milestones`}
        />
      </div>
    </div>
  );
}
