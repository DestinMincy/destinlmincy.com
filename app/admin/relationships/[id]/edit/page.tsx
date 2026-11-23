import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { updateLifecycleAction, updateRelationshipAction } from "@/app/admin/relationships/actions";
import { RelationshipForm } from "@/components/admin/RelationshipForm";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getClientRelationshipWithUsers } from "@/lib/relationships/queries";

import "@/app/styles/admin-a.css";

export const metadata: Metadata = {
  title: "Edit relationship",
};

interface EditRelationshipPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditRelationshipPage({ params }: EditRelationshipPageProps) {
  await requireAdminForPage();

  const { id } = await params;
  const relationship = await getClientRelationshipWithUsers(id);

  if (!relationship) {
    notFound();
  }

  const overview = `/admin/relationships/${relationship.id}`;

  return (
    <div className="ad-page">
      <div>
        <nav aria-label="Breadcrumb" className="crumb ad-rel-head__crumb">
          <Link href="/admin/relationships">Relationships</Link>
          <span aria-hidden="true">/</span>
          <Link href={overview}>{relationship.name}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Edit</span>
        </nav>
        <div className="ad-head">
          <h1 className="disp ad-page-title">Edit {relationship.name}</h1>
        </div>
      </div>

      <div className="ar-split ar-split--single">
        <RelationshipForm
          key={`${relationship.id}:${relationship.lifecycle}`}
          action={updateRelationshipAction.bind(null, relationship.id)}
          archiveAction={updateLifecycleAction.bind(null, relationship.id)}
          archivedHref={overview}
          cancelHref={overview}
          initialValues={{
            name: relationship.name,
            legalName: relationship.legalName ?? "",
            primaryContactName: relationship.primaryContactName ?? "",
            primaryContactEmail: relationship.primaryContactEmail ?? "",
            primaryContactPhone: relationship.primaryContactPhone ?? "",
            summary: relationship.summary ?? "",
            lifecycle: relationship.lifecycle,
          }}
          submitLabel="Save changes"
        />
      </div>
    </div>
  );
}
