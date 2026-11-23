import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { createApplicationSiteAction } from "@/app/admin/relationships/work-actions";
import { ApplicationSiteForm } from "@/components/admin/ApplicationSiteForm";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getRelationshipIdentity } from "@/lib/client-work/queries";
import { EMPTY_APPLICATION_SITE_FORM_VALUES } from "@/lib/client-work/types";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Add site or app",
};

interface NewApplicationSitePageProps {
  params: Promise<{ id: string }>;
}

export default async function NewApplicationSitePage({
  params,
}: NewApplicationSitePageProps) {
  await requireAdminForPage();
  const { id } = await params;
  const relationship = await getRelationshipIdentity(id);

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
          { label: "Sites and apps", href: `${base}/applications` },
          { label: "Add site or app" },
        ]}
        title="Add site or app"
      />

      <div className="aw-form-wrap">
        <ApplicationSiteForm
          action={createApplicationSiteAction.bind(null, id)}
          initialValues={EMPTY_APPLICATION_SITE_FORM_VALUES}
          submitLabel="Add site or app"
          cancelHref={`${base}/applications`}
        />
      </div>
    </div>
  );
}
