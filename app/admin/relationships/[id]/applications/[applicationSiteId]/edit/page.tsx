import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  archiveApplicationSiteAction,
  updateApplicationSiteAction,
} from "@/app/admin/relationships/work-actions";
import { ApplicationSiteForm } from "@/components/admin/ApplicationSiteForm";
import { ArchiveButton } from "@/components/admin/ArchiveButton";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import {
  getApplicationSite,
  getRelationshipIdentity,
} from "@/lib/client-work/queries";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Edit site or app",
};

interface EditApplicationSitePageProps {
  params: Promise<{ id: string; applicationSiteId: string }>;
}

export default async function EditApplicationSitePage({
  params,
}: EditApplicationSitePageProps) {
  await requireAdminForPage();
  const { id, applicationSiteId } = await params;
  const [relationship, application] = await Promise.all([
    getRelationshipIdentity(id),
    getApplicationSite(id, applicationSiteId),
  ]);

  if (!relationship || !application) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;
  const listHref = `${base}/applications`;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Sites and apps", href: listHref },
          { label: "Edit" },
        ]}
        title={`Edit ${application.name}`}
      />

      <div className="aw-form-wrap">
        <ApplicationSiteForm
          key={application.id}
          action={updateApplicationSiteAction.bind(
            null,
            id,
            application.id,
          )}
          initialValues={{
            name: application.name,
            type: application.type,
            productionUrl: application.productionUrl ?? "",
            stagingUrl: application.stagingUrl ?? "",
            repositoryUrl: application.repositoryUrl ?? "",
            notes: application.notes ?? "",
          }}
          submitLabel="Save"
          cancelHref={listHref}
          dangerAction={
            application.status === "ACTIVE" ? (
              <ArchiveButton
                inForm
                action={archiveApplicationSiteAction.bind(
                  null,
                  id,
                  application.id,
                )}
                label={application.name}
                redirectTo={listHref}
              />
            ) : null
          }
        />
      </div>
    </div>
  );
}
