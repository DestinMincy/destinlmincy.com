import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ContractTemplateEditor } from "@/components/admin/ContractTemplateEditor";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getRelationshipIdentity } from "@/lib/client-work/queries";
import { saveContractTemplateDraftAction } from "@/lib/contracts/actions";
import { getContractTemplateDraftSnapshot } from "@/lib/contracts/queries";
import type { TemplateSnapshot } from "@/lib/contracts/types";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Edit contract template",
};

interface EditContractTemplatePageProps {
  params: Promise<{ id: string; templateId: string }>;
}

export default async function EditContractTemplatePage({
  params,
}: EditContractTemplatePageProps) {
  await requireAdminForPage();

  const { id, templateId } = await params;
  const [relationship, draft] = await Promise.all([
    getRelationshipIdentity(id),
    getContractTemplateDraftSnapshot(id, templateId),
  ]);

  if (!relationship || !draft) {
    notFound();
  }

  const snapshot: TemplateSnapshot =
    draft.draftVersion?.snapshot != null &&
    typeof draft.draftVersion.snapshot === "object" &&
    !Array.isArray(draft.draftVersion.snapshot)
      ? (draft.draftVersion.snapshot as unknown as TemplateSnapshot)
      : { blocks: [], variables: [] };

  const base = `/admin/relationships/${id}`;
  const version = draft.draftVersion?.versionNumber;

  return (
    <div className="ad-page">
      <ContractTemplateEditor
        initialSnapshot={snapshot}
        concurrencyToken={draft.template.updatedAt.toISOString()}
        action={saveContractTemplateDraftAction.bind(null, id, templateId)}
        head={{
          crumbs: [
            { label: "Relationships", href: "/admin/relationships" },
            { label: relationship.name, href: base },
            { label: "Contracts", href: `${base}/contracts` },
            {
              label: draft.template.name,
              href: `${base}/contracts/templates/${templateId}`,
            },
            { label: "Edit" },
          ],
          title: `Edit ${draft.template.name}`,
          sub: `${version ? `Draft v${version}. ` : ""}Signed contracts keep the version they were made from.`,
        }}
      />
    </div>
  );
}
