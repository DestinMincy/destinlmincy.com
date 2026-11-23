import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { ArchiveButton } from "@/components/admin/ArchiveButton";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { TemplatePreview } from "@/components/admin/contracts/TemplatePreview";
import { shortDate } from "@/components/admin/contracts/format";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import {
  archiveContractTemplateAction,
  publishContractTemplateVersionFormAction,
  startNewDraftVersionAction,
} from "@/lib/contracts/actions";
import { templatePublishBlockers } from "@/lib/contracts/publish-checks";
import { getContractTemplate } from "@/lib/contracts/queries";
import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
import { prisma } from "@/lib/db/client";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Contract template",
};

interface ContractTemplatePageProps {
  params: Promise<{ templateId: string }>;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export default async function ContractTemplatePage({
  params,
}: ContractTemplatePageProps) {
  await requireAdminForPage();

  const { templateId } = await params;
  const template = await getContractTemplate(templateId);

  if (!template) {
    notFound();
  }

  const versionIds = template.versions.map((v) => v.id);
  const [versionUsage, clientRows] = await Promise.all([
    prisma.contractTemplateVersion.findMany({
      where: { id: { in: versionIds } },
      select: { id: true, _count: { select: { generatedContracts: true } } },
    }),
    // Templates are global: count the distinct clients across every version.
    prisma.contract.findMany({
      where: { contractTemplateVersionId: { in: versionIds } },
      select: { clientRelationshipId: true },
      distinct: ["clientRelationshipId"],
    }),
  ]);
  const usage = new Map(versionUsage.map((v) => [v.id, v._count.generatedContracts]));

  const publishedVersions = template.versions.filter((v) => v.publishedAt);
  const draftVersion = template.versions.find((v) => !v.publishedAt);
  const hasDraft = draftVersion != null;
  const latest = publishedVersions[0];
  const parsed = latest ? parseTemplateSnapshot(latest.snapshot) : null;

  const templateBase = `/admin/contracts/templates/${templateId}`;

  // A18 "Can’t publish yet": the same check the publish itself runs.
  let publishBlockers: string[] = [];
  if (template.status === "DRAFT" && draftVersion) {
    const draft = parseTemplateSnapshot(draftVersion.snapshot);
    publishBlockers = draft.ok
      ? templatePublishBlockers(draft.snapshot)
      : [draft.error];
  }

  let actions: ReactNode = null;
  if (template.status === "DRAFT") {
    actions = (
      <>
        <Link className="btn btn--sm btn--secondary" href={`${templateBase}/edit`}>
          Edit draft
        </Link>
        {hasDraft ? (
          <form action={publishContractTemplateVersionFormAction.bind(null, templateId)}>
            <button
              className="btn btn--sm btn--primary"
              type="submit"
              disabled={publishBlockers.length > 0}
            >
              Publish v{draftVersion.versionNumber}
            </button>
          </form>
        ) : null}
      </>
    );
  } else if (template.status === "PUBLISHED") {
    actions = (
      // Generating needs a client, so it starts from a relationship's
      // Contracts tab, not from this global page.
      !hasDraft ? (
        <form action={startNewDraftVersionAction.bind(null, templateId)}>
          <button className="btn btn--sm btn--secondary" type="submit">
            Start new draft version
          </button>
        </form>
      ) : null
    );
  }

  return (
    <div className="ad-page">
      <PageHead
        crumbs={[
          { label: "Contracts", href: "/admin/contracts" },
          { label: "Templates", href: "/admin/contracts/templates" },
          { label: template.name },
        ]}
        title={template.name}
        sub={`Template, ${plural(template.versions.length, "version", "versions")}, used by ${plural(clientRows.length, "client", "clients")}`}
        actions={actions}
      />

      {template.status === "ARCHIVED" ? (
        <p className="notice notice--bad" role="status">
          This template is archived and cannot be used to generate new
          contracts.
        </p>
      ) : null}

      {publishBlockers.length > 0 ? (
        <section className="ac-alert" aria-labelledby="cant-publish-heading">
          <p className="ac-alert__title" id="cant-publish-heading">
            Can’t publish yet
          </p>
          <ul>
            {publishBlockers.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="ac-detail-grid">
        <section className="panel panel--clip" aria-labelledby="versions-heading">
          <div className="panel__head">
            <h2 className="panel__title" id="versions-heading">
              Versions
            </h2>
          </div>
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Status</th>
                <th scope="col">Published</th>
                <th scope="col">Used by</th>
              </tr>
            </thead>
            <tbody>
              {template.versions.map((version) => {
                const status = !version.publishedAt
                  ? { label: "Draft", pill: "pill--neutral" }
                  : version.archivedAt
                    ? { label: "Archived", pill: "pill--outline" }
                    : { label: "Published", pill: "pill--ok" };
                const used = usage.get(version.id) ?? 0;
                return (
                  <tr key={version.id}>
                    <td data-label="Version">v{version.versionNumber}</td>
                    <td data-label="Status">
                      <span className={`pill ${status.pill}`}>{status.label}</span>
                    </td>
                    <td data-label="Published">
                      {version.publishedAt ? (
                        <span className="tab">{shortDate.format(version.publishedAt)}</span>
                      ) : (
                        <span className="ac-none">None</span>
                      )}
                    </td>
                    <td data-label="Used by">{plural(used, "contract", "contracts")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="panel panel--clip" aria-labelledby="preview-heading">
          <div className="panel__head">
            <h2 className="panel__title" id="preview-heading">
              {latest ? `Preview, v${latest.versionNumber}` : "Preview"}
            </h2>
          </div>
          <div className="panel__body">
            {!latest ? (
              <p className="muted">No published version yet.</p>
            ) : parsed?.ok ? (
              <TemplatePreview blocks={parsed.snapshot.blocks} />
            ) : (
              <p className="muted">{parsed?.error}</p>
            )}
          </div>
        </section>
      </div>

      {template.status !== "ARCHIVED" ? (
        <div className="ac-foot">
          <ArchiveButton
            action={archiveContractTemplateAction.bind(null, templateId)}
            label={template.name}
          />
        </div>
      ) : null}
    </div>
  );
}
