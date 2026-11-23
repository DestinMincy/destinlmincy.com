import type { Metadata } from "next";
import Link from "next/link";

import { ProjectStatusBadge } from "@/components/admin/ClientWorkStatusBadge";
import { formatShortDay } from "@/components/admin/work/format";
import { listAllProjects } from "@/lib/admin/lists";
import { requireAdminForPage } from "@/lib/auth/require-admin";

import "@/app/styles/admin-d.css";

export const metadata: Metadata = {
  title: "Projects",
};

/** A24: every project across every client. */
export default async function AllProjectsPage() {
  await requireAdminForPage();

  const projects = await listAllProjects();

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">Projects</h1>
          <p className="ad-page-sub">Across every client</p>
        </div>
      </div>

      <div className="panel panel--clip">
        {projects.length === 0 ? (
          <p className="ad-empty">No projects yet.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Client</th>
                <th scope="col">Status</th>
                <th scope="col">Next milestone</th>
                <th scope="col">On</th>
                <th scope="col">Target</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <tr key={project.id}>
                  <td data-label="Project">
                    <Link
                      className="al-name"
                      href={`/admin/relationships/${project.relationship.id}/projects/${project.id}`}
                    >
                      {project.name}
                    </Link>
                  </td>
                  <td data-label="Client">{project.relationship.name}</td>
                  <td data-label="Status">
                    <ProjectStatusBadge status={project.status} />
                  </td>
                  <td data-label="Next milestone">
                    {project.nextMilestone ? project.nextMilestone.title : "None"}
                  </td>
                  <td data-label="On">
                    {project.on === "you" ? (
                      <strong>You</strong>
                    ) : project.on === "client" ? (
                      "Client"
                    ) : (
                      "None"
                    )}
                  </td>
                  <td data-label="Target">
                    {project.targetDate ? (
                      <span className="tab">{formatShortDay(project.targetDate)}</span>
                    ) : (
                      <span className="al-none">Not set</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
