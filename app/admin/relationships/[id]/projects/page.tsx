import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProjectStatusBadge } from "@/components/admin/ClientWorkStatusBadge";
import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import { formatShortDay } from "@/components/admin/work/format";
import {
  getMilestoneProgressByProject,
  getRelationshipHeader,
} from "@/components/admin/work/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { listProjects } from "@/lib/client-work/queries";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Projects",
};

interface ProjectsPageProps {
  params: Promise<{ id: string }>;
}

function DayCell({ date }: { date: Date | null }) {
  if (!date) return <span className="aw-none">Not set</span>;
  return <span className="tab">{formatShortDay(date)}</span>;
}

export default async function ProjectsPage({ params }: ProjectsPageProps) {
  await requireAdminForPage();
  const { id } = await params;
  const [relationship, projects, progress] = await Promise.all([
    getRelationshipHeader(id),
    listProjects(id),
    getMilestoneProgressByProject(id),
  ]);

  if (!relationship) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;

  return (
    <div className="ad-page">
      <RelationshipHeader relationship={relationship} tab="projects" />

      <div className="aw-toolbar">
        <Link className="btn btn--sm btn--secondary" href={`${base}/projects/new`}>
          New project
        </Link>
      </div>

      <div className="panel panel--clip">
        {projects.length === 0 ? (
          <p className="ad-empty">
            No projects yet. Add a scoped piece of work for this relationship.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Site or app</th>
                <th scope="col">Status</th>
                <th scope="col">Milestones</th>
                <th scope="col">Start</th>
                <th scope="col">Target</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => {
                const counts = progress.get(project.id);
                return (
                  <tr key={project.id}>
                    <td data-label="Project">
                      <Link className="aw-name" href={`${base}/projects/${project.id}`}>
                        {project.name}
                      </Link>
                    </td>
                    <td data-label="Site or app">
                      {project.applicationSite ? (
                        project.applicationSite.name
                      ) : (
                        <span className="aw-none">None</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <ProjectStatusBadge status={project.status} />
                    </td>
                    <td data-label="Milestones">
                      {counts ? (
                        `${counts.done} of ${counts.total}`
                      ) : (
                        <span className="aw-none">None</span>
                      )}
                    </td>
                    <td data-label="Start">
                      <DayCell date={project.startDate ?? project.startsAt} />
                    </td>
                    <td data-label="Target">
                      <DayCell date={project.targetDate} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
