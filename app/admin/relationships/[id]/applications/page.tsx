import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ApplicationSiteStatusBadge } from "@/components/admin/ClientWorkStatusBadge";
import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import { displayUrl } from "@/components/admin/work/format";
import { getRelationshipHeader } from "@/components/admin/work/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { listApplicationSites } from "@/lib/client-work/queries";
import { APPLICATION_SITE_TYPE_LABELS } from "@/lib/client-work/types";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Sites and apps",
};

interface ApplicationSitesPageProps {
  params: Promise<{ id: string }>;
}

function UrlCell({ url }: { url: string | null }) {
  if (!url) return <>None</>;
  return (
    <a className="aw-url" href={url} target="_blank" rel="noreferrer" title={url}>
      {displayUrl(url)}
    </a>
  );
}

export default async function ApplicationSitesPage({
  params,
}: ApplicationSitesPageProps) {
  await requireAdminForPage();
  const { id } = await params;
  const [relationship, applications] = await Promise.all([
    getRelationshipHeader(id),
    listApplicationSites(id),
  ]);

  if (!relationship) {
    notFound();
  }

  return (
    <div className="ad-page">
      <RelationshipHeader relationship={relationship} tab="applications" />

      <div className="aw-toolbar">
        <Link
          className="btn btn--sm btn--secondary"
          href={`/admin/relationships/${id}/applications/new`}
        >
          Add site or app
        </Link>
      </div>

      <div className="panel panel--clip">
        {applications.length === 0 ? (
          <p className="ad-empty">
            No sites or apps yet. Add the assets this relationship owns or
            operates, so projects can attach to them.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Type</th>
                <th scope="col">Production</th>
                <th scope="col">Staging</th>
                <th scope="col">Repository</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {applications.map((application) => (
                <tr key={application.id}>
                  <td data-label="Name">
                    <Link
                      className="aw-name"
                      href={`/admin/relationships/${id}/applications/${application.id}/edit`}
                    >
                      {application.name}
                    </Link>
                  </td>
                  <td data-label="Type">
                    {APPLICATION_SITE_TYPE_LABELS[application.type]}
                  </td>
                  <td data-label="Production">
                    <UrlCell url={application.productionUrl} />
                  </td>
                  <td data-label="Staging">
                    <UrlCell url={application.stagingUrl} />
                  </td>
                  <td data-label="Repository">
                    <UrlCell url={application.repositoryUrl} />
                  </td>
                  <td data-label="Status">
                    <ApplicationSiteStatusBadge status={application.status} />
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
