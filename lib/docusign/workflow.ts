import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { SendEnvelopeOptions } from "@/lib/docusign/client";
import { EnvelopeNotAttemptedError } from "@/lib/docusign/envelope-state";
import { queueNotification } from "@/lib/notifications/dispatch";
import { notifyContractSent } from "@/lib/notifications/events";

/** Marks a contract whose envelope is being created. Never a real DocuSign ID. */
const PENDING_ENVELOPE_PREFIX = "pending:";

/**
 * How long a pending claim must sit before it is treated as abandoned. Long
 * enough that a slow but live send is never stolen out from under itself.
 */
export const SEND_CLAIM_STALE_AFTER_MS = 10 * 60 * 1000;

/**
 * After a send fails without proving that no envelope exists (a timeout, a
 * 5xx), recovery waits this long before trusting an empty DocuSign search:
 * a just-created envelope can take a moment to show up in it.
 */
export const AMBIGUOUS_SEND_RECHECK_AFTER_MS = 2 * 60 * 1000;

export interface SendContractDependencies {
  /** Creates the DocuSign envelope. Called at most once per successful claim. */
  createEnvelope: (
    options: SendEnvelopeOptions,
  ) => Promise<{ envelopeId: string; status: string }>;
  /** Reads the generated contract PDF from private storage. */
  getPdf: (key: string) => Promise<Buffer>;
  admin: { email: string; name: string };
  webhookUrl: string;
}

export type SendContractResult =
  | { status: "sent"; envelopeId: string }
  | { status: "contract-missing" }
  | { status: "already-sent" }
  | { status: "pdf-missing" };

/**
 * `Contract.sentAt` is the first send to DocuSign (Unit 17 R6). It is written
 * once, with the envelope id, and never moved by a later write, so the admin
 * Today wait never resets. The contract row is claimed before the send, so
 * the value read with the claim is current.
 */
export function firstSentAt(
  sentAt: Date | null,
  now: Date = new Date(),
): { sentAt?: Date } {
  return sentAt
    ? {}
    : ({ sentAt: now } satisfies Prisma.ContractUncheckedUpdateManyInput);
}

/**
 * The name DocuSign shows the signer and pre-fills on their signature: the
 * active client user with the signer's email, else the relationship's primary
 * contact when the emails match, else the email itself. The embedded signing
 * view reads the name back from DocuSign, so it always matches.
 */
async function resolveSignerName(
  clientRelationshipId: string,
  signerEmail: string | null,
): Promise<string> {
  const email = signerEmail?.trim() ?? "";
  if (!email) return "";
  const relationship = await prisma.clientRelationship.findUnique({
    where: { id: clientRelationshipId },
    select: {
      primaryContactName: true,
      primaryContactEmail: true,
      users: {
        where: { status: "ACTIVE", email: { equals: email, mode: "insensitive" } },
        select: { name: true },
        take: 1,
      },
    },
  });
  const userName = relationship?.users?.[0]?.name?.trim();
  if (userName) return userName;
  const contactName = relationship?.primaryContactName?.trim();
  if (contactName && relationship?.primaryContactEmail?.trim().toLowerCase() === email.toLowerCase()) {
    return contactName;
  }
  return email;
}

export function isPendingEnvelopeId(envelopeId: string | null): boolean {
  return envelopeId?.startsWith(PENDING_ENVELOPE_PREFIX) ?? false;
}

/**
 * Whether a failed send proves DocuSign created no envelope: the request was
 * never made, or DocuSign rejected it (4xx). A timeout, a network error or a
 * 5xx proves nothing, because DocuSign may have created the envelope anyway.
 */
function isDefinitiveSendFailure(error: unknown): boolean {
  if (error instanceof EnvelopeNotAttemptedError) return true;
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}

/**
 * Sends one contract to DocuSign at most once.
 *
 * The contract is claimed first by writing a pending marker into
 * `docusignEnvelopeId` with a conditional update, so two concurrent sends
 * cannot both reach the provider. If DocuSign did create an envelope, its ID
 * is kept so a retry cannot create a second one. A failure that proves no
 * envelope exists (see `isDefinitiveSendFailure`) releases the claim and a
 * later send can retry. Any other failure keeps the claim, with its timestamp
 * cleared so recovery treats it as abandoned at once: "Check status" then asks
 * DocuSign whether an envelope exists before anything is sent again.
 */
export async function sendContractToDocuSign(
  clientRelationshipId: string,
  contractId: string,
  dependencies: SendContractDependencies,
): Promise<SendContractResult> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, clientRelationshipId },
    select: {
      id: true,
      signerEmail: true,
      docusignEnvelopeId: true,
      sentAt: true,
      s3Key: true,
      s3Bucket: true,
      title: true,
    },
  });

  if (!contract) return { status: "contract-missing" };
  if (contract.docusignEnvelopeId) return { status: "already-sent" };
  if (!contract.s3Key || !contract.s3Bucket) return { status: "pdf-missing" };

  const claimId = `${PENDING_ENVELOPE_PREFIX}${randomUUID()}`;
  const claimed = await prisma.contract.updateMany({
    where: { id: contract.id, clientRelationshipId, docusignEnvelopeId: null },
    // The timestamp is what makes an abandoned claim distinguishable from a
    // send still in flight, which is what recovery needs.
    data: { docusignEnvelopeId: claimId, docusignSendClaimedAt: new Date() },
  });
  if (claimed.count === 0) return { status: "already-sent" };

  let providerEnvelopeId: string | undefined;
  let attempted = false;
  try {
    const [pdfBuffer, signerName] = await Promise.all([
      dependencies.getPdf(contract.s3Key),
      resolveSignerName(clientRelationshipId, contract.signerEmail),
    ]);
    attempted = true;
    const envelope = await dependencies.createEnvelope({
      pdfBuffer,
      documentName: contract.title,
      signerEmail: contract.signerEmail ?? "",
      signerName,
      adminEmail: dependencies.admin.email,
      adminName: dependencies.admin.name,
      webhookUrl: dependencies.webhookUrl,
      contractId: contract.id,
    });
    if (!envelope.envelopeId) {
      throw new Error("DocuSign did not return an envelope ID.");
    }
    providerEnvelopeId = envelope.envelopeId;

    const finalized = await prisma.contract.updateMany({
      where: { id: contract.id, docusignEnvelopeId: claimId },
      data: {
        docusignEnvelopeId: envelope.envelopeId,
        docusignStatus: envelope.status,
        status: "SENT_FOR_SIGNING",
        docusignSendClaimedAt: null,
        ...firstSentAt(contract.sentAt),
      },
    });
    if (finalized.count === 0) {
      throw new Error("The DocuSign send claim was lost before it was saved.");
    }

    // Board copy "You’ll get an email when something needs you" (Unit 17
    // R9): the first successful send only. After the response; never fails it.
    if (!contract.sentAt) {
      queueNotification("contract sent", () =>
        notifyContractSent(clientRelationshipId, contract.id),
      );
    }

    return { status: "sent", envelopeId: envelope.envelopeId };
  } catch (error: unknown) {
    const kept = await prisma.contract
      .updateMany({
        where: { id: contract.id, docusignEnvelopeId: claimId },
        data: providerEnvelopeId
          ? {
              docusignEnvelopeId: providerEnvelopeId,
              status: "SENT_FOR_SIGNING",
              docusignSendClaimedAt: null,
              ...firstSentAt(contract.sentAt),
            }
          : !attempted || isDefinitiveSendFailure(error)
            ? { docusignEnvelopeId: null, docusignSendClaimedAt: null }
            : {
                // Backdated so recovery checks DocuSign after the short
                // recheck delay instead of the full stale window.
                docusignSendClaimedAt: new Date(
                  Date.now() - SEND_CLAIM_STALE_AFTER_MS + AMBIGUOUS_SEND_RECHECK_AFTER_MS,
                ),
              },
      })
      .catch((releaseError: unknown) => {
        console.error("Failed to update the DocuSign send claim", releaseError);
        return null;
      });
    // The envelope exists and this write recorded the send, so it is a first
    // send like any other: the signer still gets the email, once. (The write
    // is conditional on the claim, which the success path above had not
    // cleared, so the two can never both send.)
    if (providerEnvelopeId && kept?.count === 1 && !contract.sentAt) {
      queueNotification("contract sent", () =>
        notifyContractSent(clientRelationshipId, contract.id),
      );
    }
    throw error;
  }
}
