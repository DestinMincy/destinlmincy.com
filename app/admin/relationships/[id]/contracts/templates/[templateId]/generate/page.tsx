import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GenerateContractForm } from "@/components/admin/GenerateContractForm";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getRelationshipIdentity } from "@/lib/client-work/queries";
import { createContractFormAction } from "@/lib/contracts/actions";
import { getContractTemplate } from "@/lib/contracts/queries";
import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
import type { TemplateVariable } from "@/lib/contracts/types";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Generate contract",
};

interface GenerateContractPageProps {
  params: Promise<{ id: string; templateId: string }>;
}

export default async function GenerateContractPage({
  params,
}: GenerateContractPageProps) {
  await requireAdminForPage();

  const { id, templateId } = await params;
  const [relationship, template] = await Promise.all([
    getRelationshipIdentity(id),
    getContractTemplate(templateId, id),
  ]);

  if (!relationship || !template) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;
  const templateHref = `${base}/contracts/templates/${templateId}`;
  const crumbs = [
    { label: "Relationships", href: "/admin/relationships" },
    { label: relationship.name, href: base },
    { label: "Contracts", href: `${base}/contracts` },
    { label: "Generate" },
  ];

  if (template.status !== "PUBLISHED") {
    return (
      <div className="ad-page">
        <PageHead
          crumbs={crumbs}
          title="Generate contract"
          sub={`For ${relationship.name}`}
        />
        <div className="ac-formcol">
          <div className="panel ac-formpanel">
            <p className="sub">Cannot generate contract</p>
            <p className="muted">
              Only published templates can be used to generate contracts.
              Publish a version first.
            </p>
            <div className="ac-actions">
              <Link className="btn btn--sm btn--secondary" href={templateHref}>
                Back to template
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const publishedVersions = template.versions.filter((v) => v.publishedAt);
  const latestVersion = publishedVersions[0];

  // Custom variables come from the latest published version snapshot.
  const parsedSnapshot = latestVersion
    ? parseTemplateSnapshot(latestVersion.snapshot)
    : null;
  const customVariables: TemplateVariable[] = parsedSnapshot?.ok
    ? parsedSnapshot.snapshot.variables
    : [];

  return (
    <div className="ad-page">
      <PageHead
        crumbs={crumbs}
        title="Generate contract"
        sub={`For ${relationship.name}`}
      />

      <div className="ac-gen-grid">
        <GenerateContractForm
          action={createContractFormAction.bind(null, id, templateId)}
          templateName={template.name}
          versions={publishedVersions.map((version) => ({
            id: version.id,
            versionNumber: version.versionNumber,
          }))}
          variables={customVariables}
          cancelHref={templateHref}
        />

        <section className="panel panel--clip" aria-labelledby="after-heading">
          <div className="panel__head">
            <h2 className="panel__title" id="after-heading">
              After you generate
            </h2>
          </div>
          <div className="panel__body">
            <ol className="ac-steps">
              <li>1. The PDF is stored privately and shows as Generated.</li>
              <li>2. Review it, then Send to DocuSign.</li>
              <li>
                3. Status moves to Out for signature, then Client signed, then
                Signed by both, from DocuSign’s webhook.
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}
