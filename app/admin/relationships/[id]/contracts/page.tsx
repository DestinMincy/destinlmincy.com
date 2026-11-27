import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DocuSignRecoveryButton } from "@/components/admin/DocuSignRecoveryButton";
import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import { ResendContractButton } from "@/components/admin/ResendContractButton";
import { SendToDocuSignButton } from "@/components/admin/SendToDocuSignButton";
import { contractStatusPill } from "@/components/admin/contracts/format";
import { getRelationshipHead } from "@/components/admin/contracts/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { listContracts } from "@/lib/contracts/queries";
import { formatInstantDay } from "@/lib/dates/calendar";
import { prisma } from "@/lib/db/client";
import { isPendingEnvelopeId } from "@/lib/docusign/workflow";
import { reminderCoolingDown, reminderLine } from "@/lib/reminders";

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
  const [relationship, contractsRaw] = await Promise.all([
    getRelationshipHead(id),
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

  // Templates are global; generation picks one for this client (A19).
  const generateHref = `/admin/relationships/${id}/contracts/generate`;
  const now = new Date();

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
                <th scope="col">Contract</th>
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
                // Resend goes through the same envelope (Unit 17 R6).
                const canResend =
                  contract.status === "SENT_FOR_SIGNING" &&
                  contract.docusignEnvelopeId != null &&
                  !sendPending;
                const reminded = canResend ? reminderLine("Resent", contract, now) : null;
                const status = contractStatusPill(
                  contract.status,
                  contract.s3Key != null,
                );
                // The title opens the contract's PDF: signed when there is one.
                const pdfKind = contract.signedS3Key
                  ? "signed"
                  : contract.s3Key
                    ? "generated"
                    : null;
                return (
                  <tr key={contract.id}>
                    <td data-label="Contract">
                      {pdfKind ? (
                        <a
                          className="ac-strong"
                          href={`/api/contracts/${contract.id}/download?doc=${pdfKind}`}
                        >
                          {contract.title}
                        </a>
                      ) : (
                        <span className="ac-strong">{contract.title}</span>
                      )}
                    </td>
                    <td data-label="Template">
                      {contract.templateInfo
                        ? `${contract.templateInfo.name} v${contract.templateInfo.version}`
                        : "No template"}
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
                        {reminded ? <span className="ac-sub">{reminded}</span> : null}
                      </span>
                    </td>
                    <td data-label="Updated">
                      <span className="tab">
                        {formatInstantDay(contract.updatedAt)}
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
                        {canResend ? (
                          <ResendContractButton
                            clientRelationshipId={id}
                            contractId={contract.id}
                            resentRecently={reminderCoolingDown(contract.lastReminderAt, now)}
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

      <p className="lbl">
        Only this client’s contracts live here. Templates are shared across
        every client:{" "}
        <Link href="/admin/contracts/templates">Contracts › Templates</Link>.
      </p>
    </div>
  );
}
