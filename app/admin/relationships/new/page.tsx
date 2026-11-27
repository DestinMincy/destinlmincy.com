import type { Metadata } from "next";
import Link from "next/link";

import { createRelationshipAction } from "@/app/admin/relationships/actions";
import { RelationshipForm } from "@/components/admin/RelationshipForm";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { EMPTY_RELATIONSHIP_FORM_VALUES } from "@/lib/relationships/types";

import "@/app/styles/admin-a.css";

export const metadata: Metadata = {
  title: "New relationship",
};

export default async function NewRelationshipPage() {
  await requireAdminForPage();

  return (
    <div className="ad-page">
      <div>
        <nav aria-label="Breadcrumb" className="crumb ad-rel-head__crumb">
          <Link href="/admin/relationships">Relationships</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">New</span>
        </nav>
        <div className="ad-head">
          <h1 className="disp ad-page-title">New relationship</h1>
        </div>
      </div>

      <div className="ar-split">
        <RelationshipForm
          action={createRelationshipAction}
          initialValues={EMPTY_RELATIONSHIP_FORM_VALUES}
          submitLabel="Create relationship"
          cancelHref="/admin/relationships"
        />
        <section className="panel panel--clip" aria-labelledby="ar-next">
          <div className="panel__head">
            <h2 className="panel__title" id="ar-next">
              What happens next
            </h2>
          </div>
          <div className="panel__body">
            <p className="ar-note">
              If you add a primary contact email, they’re emailed an invitation to the client portal as
              soon as you create it. Invite anyone else from the Overview tab.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
