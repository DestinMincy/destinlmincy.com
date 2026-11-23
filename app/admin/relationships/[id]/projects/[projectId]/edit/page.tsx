import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  archiveProjectAction,
  updateProjectAction,
} from "@/app/admin/relationships/work-actions";
import { ArchiveButton } from "@/components/admin/ArchiveButton";
import { ProjectForm } from "@/components/admin/ProjectForm";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { dateToInputValue } from "@/lib/client-work/format";
import {
  getProject,
  getRelationshipIdentity,
  listApplicationSiteOptions,
} from "@/lib/client-work/queries";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Edit project",
};

interface EditProjectPageProps {
  params: Promise<{ id: string; projectId: string }>;
}

export default async function EditProjectPage({
  params,
}: EditProjectPageProps) {
  await requireAdminForPage();
  const { id, projectId } = await params;
  const [relationship, project] = await Promise.all([
    getRelationshipIdentity(id),
    getProject(id, projectId),
  ]);

  if (!relationship || !project) {
    notFound();
  }

  const applicationSites = await listApplicationSiteOptions(
    id,
    project.applicationSiteId,
  );

  const base = `/admin/relationships/${id}`;
  const projectHref = `${base}/projects/${project.id}`;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Projects", href: `${base}/projects` },
          { label: project.name, href: projectHref },
          { label: "Edit" },
        ]}
        title={`Edit ${project.name}`}
      />

      <div className="aw-form-wrap">
        <ProjectForm
          key={project.id}
          action={updateProjectAction.bind(null, id, project.id)}
          applicationSites={applicationSites}
          initialValues={{
            name: project.name,
            status: project.status,
            applicationSiteId: project.applicationSiteId ?? "",
            createsNewAsset: project.createsNewAsset,
            summary: project.summary ?? "",
            clientFacingDescription: project.clientFacingDescription ?? "",
            startDate: dateToInputValue(project.startDate),
            targetDate: dateToInputValue(project.targetDate),
          }}
          submitLabel="Save project"
          cancelHref={projectHref}
          dangerAction={
            project.status !== "ARCHIVED" ? (
              <ArchiveButton
                inForm
                text="Archive project"
                action={archiveProjectAction.bind(null, id, project.id)}
                label={project.name}
                redirectTo={`${base}/projects`}
              />
            ) : null
          }
        />
      </div>
    </div>
  );
}
