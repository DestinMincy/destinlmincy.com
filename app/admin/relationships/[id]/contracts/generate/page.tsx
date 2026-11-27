import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GenerateContractForm } from "@/components/admin/GenerateContractForm";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getRelationshipIdentity } from "@/lib/client-work/queries";
import { createContractFormAction } from "@/lib/contracts/actions";
import {
  getTemplateVersionSnapshot,
  listGeneratableTemplates,
} from "@/lib/contracts/queries";
import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
import type { TemplateVariable } from "@/lib/contracts/types";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Generate contract",
};

type SearchParams = Record<string, string | string[] | undefined>;

interface GenerateContractPageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<SearchParams>;
}

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/**
 * A19: generate a contract for this client from any global template that has
 * a published version. `?template=` and `?version=` preselect the pickers, so
 * the variables below are always the chosen version's, rendered on the server.
 */
export default async function GenerateContractPage({
  params,
  searchParams,
}: GenerateContractPageProps) {
  await requireAdminForPage();

  const { id } = await params;
  const query = (await searchParams) ?? {};
  const [relationship, templates] = await Promise.all([
    getRelationshipIdentity(id),
    listGeneratableTemplates(),
  ]);

  if (!relationship) {
    notFound();
  }

  const base = `/admin/relationships/${id}`;
  const contractsHref = `${base}/contracts`;
  const crumbs = [
    { label: "Relationships", href: "/admin/relationships" },
    { label: relationship.name, href: base },
    { label: "Contracts", href: contractsHref },
    { label: "Generate" },
  ];

  const requestedTemplate = one(query.template);
  const template = requestedTemplate
    ? templates.find((t) => t.id === requestedTemplate)
    : templates[0];
  const requestedVersion = one(query.version);
  const version = template
    ? (template.versions.find((v) => v.id === requestedVersion) ?? template.versions[0])
    : undefined;

  if (!template || !version) {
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
              <Link
                className="btn btn--sm btn--secondary"
                href={
                  requestedTemplate
                    ? `/admin/contracts/templates/${requestedTemplate}`
                    : "/admin/contracts/templates"
                }
              >
                {requestedTemplate ? "Back to template" : "Templates"}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Only the chosen version's snapshot is read.
  const parsedSnapshot = parseTemplateSnapshot(
    await getTemplateVersionSnapshot(version.id),
  );
  const variables: TemplateVariable[] = parsedSnapshot.ok
    ? parsedSnapshot.snapshot.variables
    : [];

  return (
    <div className="ad-page">
      <PageHead
        crumbs={crumbs}
        title="Generate contract"
        sub={`For ${relationship.name}`}
      />

      <GenerateContractForm
        key={version.id}
        action={createContractFormAction.bind(null, id)}
        clientRelationshipId={id}
        generateHref={`${contractsHref}/generate`}
        templates={templates.map((t) => ({ id: t.id, name: t.name }))}
        templateId={template.id}
        templateName={template.name}
        versions={template.versions.map((v) => ({
          id: v.id,
          versionNumber: v.versionNumber,
        }))}
        versionId={version.id}
        variables={variables}
        cancelHref={contractsHref}
        aside={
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
        }
      />
    </div>
  );
}
