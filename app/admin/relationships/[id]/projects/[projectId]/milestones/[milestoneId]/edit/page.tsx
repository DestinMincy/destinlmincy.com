import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DeleteMilestoneButton } from "@/components/admin/DeleteMilestoneButton";
import { MilestoneForm } from "@/components/admin/MilestoneForm";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { gateWithAmount } from "@/components/admin/work/format";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getProject, getRelationshipIdentity } from "@/lib/client-work/queries";
import {
  deleteMilestoneAction,
  updateMilestoneAction,
} from "@/lib/milestones/actions";
import { getMilestone } from "@/lib/milestones/queries";
import { listPaymentGates } from "@/lib/payment-gates/queries";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Edit milestone",
};

interface EditMilestonePageProps {
  params: Promise<{
    id: string;
    projectId: string;
    milestoneId: string;
  }>;
}

export default async function EditMilestonePage({
  params,
}: EditMilestonePageProps) {
  await requireAdminForPage();

  const { id, projectId, milestoneId } = await params;
  const [relationship, project, milestone, allPaymentGates] = await Promise.all(
    [
      getRelationshipIdentity(id),
      getProject(id, projectId),
      getMilestone(milestoneId, id),
      listPaymentGates(id),
    ],
  );

  if (!relationship || !project || !milestone || milestone.project.id !== projectId) {
    notFound();
  }

  const paymentGates = allPaymentGates.map((g) => ({
    id: g.id,
    label: gateWithAmount(g.label, formatPaymentGateAmount(g.amount, g.currency)),
  }));

  const initialValues = {
    title: milestone.title,
    status: milestone.status,
    targetDate: milestone.targetDate
      ? milestone.targetDate.toISOString().split("T")[0]
      : "",
    approvalRequired: milestone.approvalRequired,
    clientFacingUpdate: milestone.clientFacingUpdate ?? "",
    paymentDependencyId: milestone.paymentDependencyId ?? "",
  };

  const base = `/admin/relationships/${id}`;
  const projectHref = `${base}/projects/${projectId}`;
  const milestoneHref = `${projectHref}/milestones/${milestoneId}`;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: project.name, href: projectHref },
          { label: "Milestones", href: `${projectHref}/milestones` },
          { label: milestone.title, href: milestoneHref },
          { label: "Edit" },
        ]}
        title="Edit milestone"
      />

      <div className="aw-form-wrap">
        <MilestoneForm
          action={updateMilestoneAction.bind(null, milestoneId, id, projectId)}
          initialValues={initialValues}
          paymentGates={paymentGates}
          submitLabel="Save milestone"
          cancelHref={milestoneHref}
          concurrencyToken={milestone.updatedAt.toISOString()}
          dangerAction={
            <DeleteMilestoneButton
              action={deleteMilestoneAction.bind(null, milestoneId, id, projectId)}
            />
          }
        />
      </div>
    </div>
  );
}
