import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { createProjectAction } from "@/app/admin/relationships/work-actions";
import { ProjectForm } from "@/components/admin/ProjectForm";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import {
  getRelationshipIdentity,
  listApplicationSiteOptions,
} from "@/lib/client-work/queries";
import { EMPTY_PROJECT_FORM_VALUES } from "@/lib/client-work/types";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "New project",
};

interface NewProjectPageProps {
  params: Promise<{ id: string }>;
}

export default async function NewProjectPage({ params }: NewProjectPageProps) {
  await requireAdminForPage();
  const { id } = await params;
  const [relationship, applicationSites] = await Promise.all([
    getRelationshipIdentity(id),
    listApplicationSiteOptions(id),
  ]);

  if (!relationship) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Projects", href: `${base}/projects` },
          { label: "New project" },
        ]}
        title="New project"
      />

      <div className="aw-form-wrap">
        <ProjectForm
          action={createProjectAction.bind(null, id)}
          applicationSites={applicationSites}
          initialValues={EMPTY_PROJECT_FORM_VALUES}
          submitLabel="Save project"
          cancelHref={`${base}/projects`}
        />
      </div>
    </div>
  );
}
