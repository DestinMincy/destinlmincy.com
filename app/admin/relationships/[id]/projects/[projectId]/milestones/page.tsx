import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { MilestoneTable, type GateSummary } from "@/components/admin/work/MilestoneTable";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getProject, getRelationshipIdentity } from "@/lib/client-work/queries";
import { listMilestones } from "@/lib/milestones/queries";
import { listPaymentGates } from "@/lib/payment-gates/queries";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Milestones",
};

interface MilestonesPageProps {
  params: Promise<{ id: string; projectId: string }>;
}

export default async function MilestonesPage({ params }: MilestonesPageProps) {
  await requireAdminForPage();

  const { id, projectId } = await params;
  const [relationship, project] = await Promise.all([
    getRelationshipIdentity(id),
    getProject(id, projectId),
  ]);

  if (!relationship || !project) {
    notFound();
  }

  const [milestones, paymentGates] = await Promise.all([
    listMilestones(id, { projectId }),
    listPaymentGates(id),
  ]);
  const gates = new Map<string, GateSummary>(
    paymentGates.map((gate) => [gate.id, { label: gate.label, status: gate.status }]),
  );

  const base = `/admin/relationships/${id}`;
  const projectHref = `${base}/projects/${projectId}`;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Projects", href: `${base}/projects` },
          { label: project.name, href: projectHref },
          { label: "Milestones" },
        ]}
        title="Milestones"
        sub={`${project.name}, ${relationship.name}`}
        actions={
          <Link
            className="btn btn--sm btn--primary"
            href={`${projectHref}/milestones/new`}
          >
            Add milestone
          </Link>
        }
      />

      <div className="panel panel--clip">
        {milestones.length === 0 ? (
          <p className="ad-empty">
            No milestones yet. Milestones show the client where the project
            stands.
          </p>
        ) : (
          <MilestoneTable
            milestones={milestones}
            gates={gates}
            hrefBase={`${projectHref}/milestones`}
            showApproval
          />
        )}
      </div>

      <p className="lbl">
        Drag to reorder is not in this version: order follows target date.
      </p>
    </div>
  );
}
