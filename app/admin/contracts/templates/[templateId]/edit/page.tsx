import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ContractTemplateEditor } from "@/components/admin/ContractTemplateEditor";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { saveContractTemplateDraftAction } from "@/lib/contracts/actions";
import { getContractTemplateDraftSnapshot } from "@/lib/contracts/queries";
import type { TemplateSnapshot } from "@/lib/contracts/types";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Edit contract template",
};

interface EditContractTemplatePageProps {
  params: Promise<{ templateId: string }>;
}

export default async function EditContractTemplatePage({
  params,
}: EditContractTemplatePageProps) {
  await requireAdminForPage();

  const { templateId } = await params;
  const draft = await getContractTemplateDraftSnapshot(templateId);

  if (!draft) {
    notFound();
  }

  const snapshot: TemplateSnapshot =
    draft.draftVersion?.snapshot != null &&
    typeof draft.draftVersion.snapshot === "object" &&
    !Array.isArray(draft.draftVersion.snapshot)
      ? (draft.draftVersion.snapshot as unknown as TemplateSnapshot)
      : { blocks: [], variables: [] };

  const templates = "/admin/contracts/templates";
  const version = draft.draftVersion?.versionNumber;

  return (
    <div className="ad-page">
      <ContractTemplateEditor
        initialSnapshot={snapshot}
        concurrencyToken={draft.template.updatedAt.toISOString()}
        action={saveContractTemplateDraftAction.bind(null, templateId)}
        versionNumber={version}
        head={{
          crumbs: [
            { label: "Contracts", href: "/admin/contracts" },
            { label: "Templates", href: templates },
            { label: draft.template.name, href: `${templates}/${templateId}` },
            { label: "Edit" },
          ],
          title: `Edit ${draft.template.name}`,
          sub: `${version ? `Draft v${version}. ` : ""}Signed contracts keep the version they were made from.`,
        }}
      />
    </div>
  );
}
