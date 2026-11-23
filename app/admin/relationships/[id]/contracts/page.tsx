import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DocuSignRecoveryButton } from "@/components/admin/DocuSignRecoveryButton";
import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import { SendToDocuSignButton } from "@/components/admin/SendToDocuSignButton";
import {
  TEMPLATE_STATUS_PILL,
  contractStatusPill,
  shortDate,
} from "@/components/admin/contracts/format";
import { getRelationshipHead } from "@/components/admin/contracts/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { listContractTemplates, listContracts } from "@/lib/contracts/queries";
import { prisma } from "@/lib/db/client";
import { isPendingEnvelopeId } from "@/lib/docusign/workflow";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Contracts",
};

interface ContractsPageProps {
  params: Promise<{ id: string }>;
}

export default async function ContractsPage({ params }: ContractsPageProps) {
  await requireAdminForPage();

  const { id } = await params;
  const [relationship, templates, contractsRaw] = await Promise.all([
    getRelationshipHead(id),
    listContractTemplates(id),
    listContracts(id),
  ]);

  if (!relationship) {
    notFound();
  }

  // Enrich contracts with template names.
  const versionIds = contractsRaw
    .map((c) => c.contractTemplateVersionId)
    .filter((v): v is string => v != null);

  const versionNames =
    versionIds.length > 0
      ? await prisma.contractTemplateVersion.findMany({
          where: { id: { in: versionIds } },
          select: {
            id: true,
            versionNumber: true,
            contractTemplate: { select: { name: true } },
          },
        })
      : [];

  const versionNameMap = new Map(
    versionNames.map((v) => [
      v.id,
      { name: v.contractTemplate.name, version: v.versionNumber },
    ]),
  );

  const contracts = contractsRaw.map((c) => ({
    ...c,
    templateInfo: c.contractTemplateVersionId
      ? versionNameMap.get(c.contractTemplateVersionId)
      : undefined,
  }));

  const base = `/admin/relationships/${id}/contracts`;
  // Generation lives on each published template until templates become
  // global (R5): one published template goes straight to its form,
  // otherwise the button jumps to the template list below.
  const published = templates.filter((t) => t.status === "PUBLISHED");
  const generateHref =
    published.length === 1
      ? `${base}/templates/${published[0].id}/generate`
      : "#templates";

  return (
    <div className="ad-page">
      <RelationshipHeader relationship={relationship} tab="contracts" />

      <section className="panel panel--clip" aria-labelledby="contracts-heading">
        <div className="panel__head">
          <h2 className="panel__title" id="contracts-heading">
            Contracts
          </h2>
          <Link className="btn btn--sm btn--primary" href={generateHref}>
            Generate contract
          </Link>
        </div>

        {contracts.length === 0 ? (
          <p className="ad-empty">
            No contracts yet. Generate one from a published template.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Template</th>
                <th scope="col">Signer</th>
                <th scope="col">Status</th>
                <th scope="col">Updated</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((contract) => {
                const sendPending = isPendingEnvelopeId(
                  contract.docusignEnvelopeId,
                );
                const isFinal =
                  contract.status === "COMPLETE" ||
                  contract.status === "VOIDED";
                const canSend =
                  !contract.docusignEnvelopeId &&
                  contract.s3Key != null &&
                  !isFinal;
                // Status can only be pulled for a real envelope id.
                const canSync =
                  contract.docusignEnvelopeId != null &&
                  !sendPending &&
                  !isFinal;
                const status = contractStatusPill(
                  contract.status,
                  contract.s3Key != null,
                );
                return (
                  <tr key={contract.id}>
                    <td data-label="Template">
                      <span className="ac-strong">
                        {contract.templateInfo
                          ? `${contract.templateInfo.name} v${contract.templateInfo.version}`
                          : "No template"}
                      </span>
                    </td>
                    <td data-label="Signer">
                      {contract.signerEmail ?? (
                        <span className="ac-none">None</span>
                      )}
                    </td>
                    <td data-label="Status">
                      <span>
                        <span className={`pill ${status.pill}`}>
                          {status.label}
                        </span>
                        {sendPending ? (
                          <span className="ac-sub">
                            DocuSign didn’t confirm the envelope
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td data-label="Updated">
                      <span className="tab">
                        {shortDate.format(contract.updatedAt)}
                      </span>
                    </td>
                    <td data-label="">
                      <div className="ac-row-actions">
                        {contract.signedS3Key ? (
                          <a href={`/api/contracts/${contract.id}/download?doc=signed`}>
                            PDF
                          </a>
                        ) : contract.s3Key ? (
                          <a href={`/api/contracts/${contract.id}/download?doc=generated`}>
                            PDF
                          </a>
                        ) : null}
                        {contract.signedS3Key && contract.s3Key ? (
                          <a href={`/api/contracts/${contract.id}/download?doc=generated`}>
                            Generated
                          </a>
                        ) : null}
                        {canSend ? (
                          <SendToDocuSignButton
                            clientRelationshipId={id}
                            contractId={contract.id}
                          />
                        ) : null}
                        {sendPending ? (
                          <DocuSignRecoveryButton
                            clientRelationshipId={id}
                            contractId={contract.id}
                            mode="recover-send"
                          />
                        ) : null}
                        {canSync ? (
                          <DocuSignRecoveryButton
                            clientRelationshipId={id}
                            contractId={contract.id}
                            mode="sync-status"
                          />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section
        className="panel panel--clip ac-templates"
        id="templates"
        aria-labelledby="templates-heading"
      >
        <div className="panel__head">
          <h2 className="panel__title" id="templates-heading">
            Templates
          </h2>
          <Link className="btn btn--sm btn--secondary" href={`${base}/templates/new`}>
            New template
          </Link>
        </div>

        {templates.length === 0 ? (
          <p className="ad-empty">
            No contract templates yet. Create one to start building your
            contract library.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Template</th>
                <th scope="col">Status</th>
                <th scope="col">Versions</th>
                <th scope="col">Updated</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {templates.map((template) => {
                const status = TEMPLATE_STATUS_PILL[template.status];
                return (
                  <tr key={template.id}>
                    <td data-label="Template">
                      <Link
                        className="ac-strong"
                        href={`${base}/templates/${template.id}`}
                      >
                        {template.name}
                      </Link>
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${status.pill}`}>{status.label}</span>
                    </td>
                    <td data-label="Versions" className="tab">
                      {template._count.versions}
                    </td>
                    <td data-label="Updated">
                      <span className="tab">
                        {shortDate.format(template.updatedAt)}
                      </span>
                    </td>
                    <td data-label="">
                      {template.status === "PUBLISHED" ? (
                        <Link href={`${base}/templates/${template.id}/generate`}>
                          Generate
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
