import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SigningRefresh } from "@/components/portal/contracts/SigningRefresh";
import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { formatInstantDay } from "@/lib/dates/calendar";
import type { ContractStatus } from "@/lib/generated/prisma/enums";
import { listPortalContractRows } from "@/lib/portal/queries";

import "@/app/styles/portal-b.css";

export const metadata: Metadata = {
  title: "Contracts",
};

/**
 * ContractStatus in the client's words (P06). DRAFT and GENERATED are never
 * listed here (`CLIENT_VISIBLE_CONTRACT_STATUSES`); their entries only keep
 * the map total.
 */
const CONTRACT_STATUS: Record<ContractStatus, { label: string; pill: string }> = {
  DRAFT: { label: "Draft", pill: "pill--neutral" },
  GENERATED: { label: "Not sent yet", pill: "pill--neutral" },
  SENT_FOR_SIGNING: { label: "Waiting for your signature", pill: "pill--gold" },
  CLIENT_SIGNED: { label: "Signed by you", pill: "pill--blue" },
  COMPLETE: { label: "Signed by both", pill: "pill--ok" },
  VOIDED: { label: "Voided", pill: "pill--outline" },
};

/** Redirect notices from /api/contracts/[id]/sign when DocuSign can't open. */
const SIGNING_NOTICES: Record<string, { text: string; tone: string }> = {
  "not-signer": {
    text: "Only the person named as the signer can sign this contract.",
    tone: "notice--info",
  },
  email: {
    text: "This contract was sent before in-portal signing. Use the signing link in your DocuSign email.",
    tone: "notice--info",
  },
  error: {
    text: "DocuSign did not open. Try again in a minute.",
    tone: "notice--bad",
  },
};

export default async function PortalContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in?redirect_url=/portal");

  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership) return null;

  const [contracts, params] = await Promise.all([
    listPortalContractRows(membership.clientRelationshipId),
    searchParams,
  ]);

  const signingCode =
    typeof params.signing === "string" ? params.signing : undefined;
  const notice =
    signingCode && Object.hasOwn(SIGNING_NOTICES, signingCode)
      ? SIGNING_NOTICES[signingCode]
      : null;
  const awaitingSignature = contracts.some(
    (contract) => contract.status === "SENT_FOR_SIGNING",
  );

  return (
    <div className="pc-page">
      <h1 className="disp pc-title">Contracts</h1>

      {notice ? (
        <p className={`notice ${notice.tone}`} role="status">
          {notice.text}
        </p>
      ) : null}

      {contracts.length === 0 ? (
        <div className="panel panel__body">
          <p className="muted">No contracts on file yet.</p>
        </div>
      ) : (
        <div className="panel panel--clip">
          <table className="tbl pc-table">
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col">Status</th>
                <th scope="col">Signed</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((contract) => {
                const status = CONTRACT_STATUS[
                  contract.status as ContractStatus
                ] ?? { label: contract.status, pill: "pill--neutral" };
                const canSign = contract.status === "SENT_FOR_SIGNING";
                // The signed copy is the one that matters to the client, so
                // it wins when both documents exist.
                const doc = contract.hasSignedPdf
                  ? "signed"
                  : contract.hasGeneratedPdf
                    ? "generated"
                    : null;
                return (
                  <tr key={contract.id}>
                    <td data-label="Document">
                      <strong>{contract.title}</strong>
                      {contract.versionNumber !== null ? (
                        <p className="lbl">Version {contract.versionNumber}</p>
                      ) : null}
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${status.pill}`}>
                        {status.label}
                      </span>
                    </td>
                    <td data-label="Signed">
                      {contract.signedAt ? (
                        <span className="tab">
                          {/* An instant: the day it fell on in New York. */}
                          {formatInstantDay(contract.signedAt)}
                        </span>
                      ) : (
                        "None"
                      )}
                    </td>
                    <td data-label="">
                      {canSign ? (
                        <a
                          className="btn btn--sm btn--primary"
                          href={`/api/contracts/${contract.id}/sign`}
                          target="_blank"
                          rel="noopener"
                        >
                          Review and sign
                        </a>
                      ) : doc ? (
                        <a
                          className="pc-download"
                          href={`/api/contracts/${contract.id}/download?doc=${doc}`}
                        >
                          Download PDF
                        </a>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="lbl">
        Review and sign opens DocuSign in a new tab. When you finish, this page
        updates on its own.
      </p>

      <SigningRefresh active={awaitingSignature} />
    </div>
  );
}
