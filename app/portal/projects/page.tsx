import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  countApproved,
  formatCalendarDate,
  isClientReview,
  isMilestoneDone,
  siteTypeLabel,
} from "@/components/portal/project/format";
import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { listPortalProjectSummaries } from "@/lib/portal/queries";

import "@/app/styles/portal-a.css";

export const metadata: Metadata = {
  title: "Projects",
};

/** Client-facing project status pills (P03). */
const PROJECT_PILL: Record<string, { label: string; tone: string }> = {
  PLANNED: { label: "Planned", tone: "pill--neutral" },
  ACTIVE: { label: "Active", tone: "pill--blue" },
  IN_PROGRESS: { label: "In progress", tone: "pill--blue" },
  ON_HOLD: { label: "On hold", tone: "pill--neutral" },
  PAUSED: { label: "Paused", tone: "pill--neutral" },
  COMPLETE: { label: "Complete", tone: "pill--ok" },
  COMPLETED: { label: "Complete", tone: "pill--ok" },
  ARCHIVED: { label: "Archived", tone: "pill--neutral" },
};

export default async function PortalProjectsPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in?redirect_url=/portal");

  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership) return null;

  const projects = await listPortalProjectSummaries(membership.clientRelationshipId);

  return (
    <div className="pp-page">
      <header className="pp-head">
        <h1 className="disp pp-title">Projects</h1>
      </header>

      {projects.length === 0 ? (
        <div className="panel panel__body">
          <p className="muted">No active projects at the moment.</p>
        </div>
      ) : (
        <div className="panel panel--clip">
          <table className="tbl pp-projects">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Status</th>
                <th scope="col">Progress</th>
                <th scope="col">Next milestone</th>
                <th scope="col">Target</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => {
                const pill = PROJECT_PILL[project.status] ?? {
                  label: project.status,
                  tone: "pill--neutral",
                };
                const type = siteTypeLabel(project.siteType);
                const total = project.milestones.length;
                const next = project.milestones.find((m) => !isMilestoneDone(m.status));
                return (
                  <tr key={project.id}>
                    <td data-label="Project">
                      <div>
                        <Link className="pp-projects__name" href={`/portal/projects/${project.id}`}>
                          {project.name}
                        </Link>
                        {type ? <p className="lbl">{type}</p> : null}
                      </div>
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${pill.tone}`}>{pill.label}</span>
                    </td>
                    <td data-label="Progress">
                      {total > 0 ? `${countApproved(project.milestones)} of ${total} approved` : "None"}
                    </td>
                    <td data-label="Next milestone">
                      {next ? (
                        <span className="pp-projects__next">
                          {next.title}
                          {isClientReview(next) ? (
                            <span className="pill pill--gold">Your review</span>
                          ) : null}
                        </span>
                      ) : (
                        "None"
                      )}
                    </td>
                    <td data-label="Target">
                      {project.targetDate ? (
                        <span className="tab">{formatCalendarDate(project.targetDate)}</span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
