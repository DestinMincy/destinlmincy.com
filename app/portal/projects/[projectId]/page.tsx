import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ApprovalForm, type ReviewMilestone } from "@/components/portal/ApprovalForm";
import { MilestoneTrack } from "@/components/portal/project/MilestoneTrack";
import {
  AboutPanel,
  DeliverablesPanel,
  MilestonesPanel,
  latestApprovalDate,
} from "@/components/portal/project/ProjectPanels";
import {
  formatCalendarDate,
  isClientReview,
  siteTypeLabel,
} from "@/components/portal/project/format";
import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { getPortalProjectDetail, type PortalDeliverable } from "@/lib/portal/queries";

import "@/app/styles/portal-a.css";

export const metadata: Metadata = {
  title: "Project",
};

interface ProjectDetailPageProps {
  params: Promise<{ projectId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** "Web application. Started Sep 22, launch target Dec 6." */
function projectSubtitle(project: {
  siteType: string | null;
  startDate: Date | null;
  targetDate: Date | null;
}): string | null {
  const sentences: string[] = [];
  const type = siteTypeLabel(project.siteType);
  if (type) sentences.push(`${type}.`);
  const dates: string[] = [];
  if (project.startDate) dates.push(`started ${formatCalendarDate(project.startDate)}`);
  if (project.targetDate) dates.push(`launch target ${formatCalendarDate(project.targetDate)}`);
  if (dates.length > 0) {
    const text = dates.join(", ");
    sentences.push(`${text[0].toUpperCase()}${text.slice(1)}.`);
  }
  return sentences.length > 0 ? sentences.join(" ") : null;
}

export default async function PortalProjectDetailPage({
  params,
  searchParams,
}: ProjectDetailPageProps) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in?redirect_url=/portal");

  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership) return null;

  const { projectId } = await params;
  const project = await getPortalProjectDetail(
    projectId,
    membership.clientRelationshipId,
  );

  if (!project) {
    notFound();
  }

  const { clientRelationshipId } = membership;
  const query = (await searchParams) ?? {};
  const openChangesFor = typeof query.changes === "string" ? query.changes : null;

  const subtitle = projectSubtitle(project);

  const reviews: ReviewMilestone[] = project.milestones.flatMap((m, index) =>
    isClientReview(m)
      ? [{ id: m.id, number: index + 1, title: m.title, update: m.clientFacingUpdate }]
      : [],
  );

  // Every client-visible deliverable on the project, including ones attached
  // only to a milestone, newest first.
  const deliverables = new Map<string, PortalDeliverable>();
  for (const d of project.deliverables) deliverables.set(d.id, d);
  for (const m of project.milestones) {
    for (const d of m.deliverables) deliverables.set(d.id, d);
  }
  const deliverableRows = [...deliverables.values()].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  const description = project.clientFacingDescription ?? project.clientDescription;
  const hasSide = deliverableRows.length > 0 || Boolean(description);

  return (
    <div className="pp-page">
      <header className="pp-head">
        <nav aria-label="Breadcrumb" className="crumb pp-crumb">
          <Link href="/portal/projects">Projects</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{project.name}</span>
        </nav>
        <h1 className="disp pp-title">{project.name}</h1>
        {subtitle ? <p className="pp-sub">{subtitle}</p> : null}
      </header>

      {project.milestones.length > 0 ? (
        <div className="panel pp-track-panel">
          <MilestoneTrack
            milestones={project.milestones.map((m) => ({
              ...m,
              approvedAt: latestApprovalDate(m),
            }))}
          />
        </div>
      ) : null}

      <div className={hasSide ? "pp-grid" : "pp-grid pp-grid--single"}>
        <div className="pp-col">
          {/* The review cards appear only while a milestone is up for the
              client's review. The server enforces the same rule. */}
          <ApprovalForm
            clientRelationshipId={clientRelationshipId}
            milestones={reviews}
            openChangesFor={openChangesFor}
          />
          <MilestonesPanel milestones={project.milestones} />
        </div>
        {hasSide ? (
          <div className="pp-col">
            <DeliverablesPanel deliverables={deliverableRows} />
            <AboutPanel description={description} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
