import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CreateContractTemplateForm } from "@/components/admin/CreateContractTemplateForm";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { createContractTemplateAction } from "@/lib/contracts/actions";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getRelationshipIdentity } from "@/lib/client-work/queries";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "New contract template",
};

interface NewContractTemplatePageProps {
  params: Promise<{ id: string }>;
}

export default async function NewContractTemplatePage({
  params,
}: NewContractTemplatePageProps) {
  await requireAdminForPage();

  const { id } = await params;
  const relationship = await getRelationshipIdentity(id);

  if (!relationship) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;

  return (
    <div className="ad-page">
      <PageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Contracts", href: `${base}/contracts` },
          { label: "New template" },
        ]}
        title="New contract template"
        sub={`For ${relationship.name}`}
      />

      <div className="ac-formcol">
        <CreateContractTemplateForm
          action={createContractTemplateAction.bind(null, id)}
          cancelHref={`${base}/contracts`}
        />
      </div>
    </div>
  );
}
