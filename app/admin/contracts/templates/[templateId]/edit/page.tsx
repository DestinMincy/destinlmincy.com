import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ContractTemplateEditor } from "@/components/admin/ContractTemplateEditor";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { saveContractTemplateDraftAction } from "@/lib/contracts/actions";
import { getContractTemplateDraftSnapshot } from "@/lib/contracts/queries";
import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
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

  // The same reader the publish check uses, so the editor never receives a
  // half-shaped snapshot (older drafts stored no variables list).
  const parsed = draft.draftVersion ? parseTemplateSnapshot(draft.draftVersion.snapshot) : null;

  const templates = "/admin/contracts/templates";
  const version = draft.draftVersion?.versionNumber;

  if (parsed && !parsed.ok) {
    // Opening the editor on content it cannot read would save over it.
    return (
      <div className="ad-page">
        <div className="ad-head">
          <div>
            <h1 className="disp ad-page-title">Edit {draft.template.name}</h1>
            <p className="ad-page-sub">{parsed.error}</p>
          </div>
        </div>
        <p className="ad-empty">
          This draft can’t be opened in the editor.{" "}
          <Link href={`${templates}/${templateId}`}>Back to the template</Link>
        </p>
      </div>
    );
  }

  const snapshot: TemplateSnapshot = parsed?.ok ? parsed.snapshot : { blocks: [], variables: [] };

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
