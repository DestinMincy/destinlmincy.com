import type { Metadata } from "next";

import { CreateContractTemplateForm } from "@/components/admin/CreateContractTemplateForm";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { createContractTemplateAction } from "@/lib/contracts/actions";
import { listTemplateStartingPoints } from "@/lib/contracts/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "New contract template",
};

const TEMPLATES = "/admin/contracts/templates";

/**
 * A16: templates are global, so a new one belongs to no relationship. It
 * starts blank or as a copy of an existing template's latest version.
 */
export default async function NewContractTemplatePage() {
  await requireAdminForPage();

  const startingPoints = await listTemplateStartingPoints();

  return (
    <div className="ad-page">
      <PageHead
        crumbs={[
          { label: "Contracts", href: "/admin/contracts" },
          { label: "Templates", href: TEMPLATES },
          { label: "New template" },
        ]}
        title="New contract template"
        sub="Shared by every client"
      />

      <div className="ac-formcol">
        <CreateContractTemplateForm
          action={createContractTemplateAction}
          cancelHref={TEMPLATES}
          startingPoints={startingPoints}
        />
      </div>
    </div>
  );
}
