import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DeliverableForm } from "@/components/admin/DeliverableForm";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getProject, getRelationshipIdentity } from "@/lib/client-work/queries";
import { createDeliverableAction } from "@/lib/milestones/actions";
import { getMilestone } from "@/lib/milestones/queries";
import { EMPTY_DELIVERABLE_FORM_VALUES } from "@/lib/milestones/types";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Add deliverable",
};

interface NewDeliverablePageProps {
  params: Promise<{ id: string; projectId: string }>;
  searchParams: Promise<{ milestoneId?: string }>;
}

export default async function NewDeliverablePage({
  params,
  searchParams,
}: NewDeliverablePageProps) {
  await requireAdminForPage();

  const { id, projectId } = await params;
  const { milestoneId } = await searchParams;

  const [relationship, project, milestone] = await Promise.all([
    getRelationshipIdentity(id),
    getProject(id, projectId),
    milestoneId ? getMilestone(milestoneId, id) : Promise.resolve(null),
  ]);

  if (!relationship || !project) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;
  const projectHref = `${base}/projects/${projectId}`;
  const cancelHref =
    milestoneId
      ? `${projectHref}/milestones/${milestoneId}`
      : projectHref;
  const milestoneTitle =
    milestone && milestone.project.id === projectId ? milestone.title : null;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: project.name, href: projectHref },
          { label: "Add deliverable" },
        ]}
        title="Add deliverable"
        sub={milestoneTitle ? `${milestoneTitle}, ${project.name}` : project.name}
      />

      <div className="aw-form-wrap">
        <DeliverableForm
          action={createDeliverableAction.bind(
            null,
            id,
            projectId,
            milestoneId ?? null,
          )}
          initialValues={EMPTY_DELIVERABLE_FORM_VALUES}
          cancelHref={cancelHref}
          submitLabel="Add deliverable"
        />
      </div>
    </div>
  );
}
