import { errorMessage } from "@/lib/errors";
import { prisma } from "@/lib/db/client";
import { recordIntegrationEvent, resolveArchiveFailures } from "@/lib/integrations/events";
import { downloadSignedPdf } from "@/lib/docusign/client";
import { TERMINAL_STATUSES } from "@/lib/docusign/progress";
import { isPrivateStorageConfigured, uploadToPrivateS3 } from "@/lib/storage/s3";

/**
 * How long one webhook delivery may hold the archive claim. A claim older than
 * this is treated as abandoned (the process died mid-archive) and can be taken
 * over by a later delivery.
 */
export const ARCHIVE_CLAIM_TTL_MS = 5 * 60 * 1000;

export interface CompletionDependencies {
  downloadSignedPdf: (envelopeId: string) => Promise<Buffer>;
  uploadToPrivateS3: (
    key: string,
    body: Buffer,
    contentType: string,
  ) => Promise<{ bucket: string; key: string }>;
}

const defaultDependencies: CompletionDependencies = {
  downloadSignedPdf,
  uploadToPrivateS3,
};

export interface CompletedEnvelope {
  contractId: string;
  clientRelationshipId: string;
  envelopeId: string;
  /** The raw DocuSign status string, stored on the contract. */
  docusignStatus: string;
  /** When DocuSign says the envelope completed. Falls back to the archive time. */
  completedAt?: Date | null;
  /**
   * When the client signer signed, if this notification says so. Only fills
   * an empty `clientSignedAt` (a missed "client signed" notification); a date
   * already stored is kept.
   */
  clientSignedAt?: Date | null;
}

export type CompletionResult =
  /** The signed PDF is stored and the contract is COMPLETE. */
  | { status: "completed"; s3Key: string }
  /** An earlier delivery already completed the contract. */
  | { status: "already-complete" }
  /** Another delivery holds the claim right now. */
  | { status: "in-progress" }
  /** AWS_REGION or S3_PRIVATE_BUCKET is unset, so nothing can be archived. */
  | { status: "storage-not-configured" }
  /** The download or upload failed. The claim is released for a retry. */
  | { status: "archive-failed" };

/**
 * Archives the signed PDF and only then marks the contract COMPLETE
 * (Unit 08: "Mark contract complete only after ... Store signed PDF in
 * private S3"). Any non-`completed` result leaves the contract as it was, so
 * the webhook can answer non-2xx and DocuSign Connect retries the delivery.
 */
export async function completeSignedContract(
  envelope: CompletedEnvelope,
  dependencies: CompletionDependencies = defaultDependencies,
  now: Date = new Date(),
): Promise<CompletionResult> {
  if (!isPrivateStorageConfigured()) {
    return { status: "storage-not-configured" };
  }

  const claimed = await prisma.contract.updateMany({
    where: {
      id: envelope.contractId,
      docusignEnvelopeId: envelope.envelopeId,
      status: { notIn: [...TERMINAL_STATUSES] },
      OR: [
        { signedPdfArchiveClaimedAt: null },
        {
          signedPdfArchiveClaimedAt: {
            lt: new Date(now.getTime() - ARCHIVE_CLAIM_TTL_MS),
          },
        },
      ],
    },
    data: { signedPdfArchiveClaimedAt: now },
  });

  if (claimed.count === 0) {
    const current = await prisma.contract.findUnique({
      where: { id: envelope.contractId },
      select: { status: true },
    });
    return current?.status === "COMPLETE"
      ? { status: "already-complete" }
      : { status: "in-progress" };
  }

  try {
    const signedPdf = await dependencies.downloadSignedPdf(envelope.envelopeId);
    const signedKey = `contracts/${envelope.clientRelationshipId}/signed-${envelope.envelopeId}.pdf`;
    const stored = await dependencies.uploadToPrivateS3(
      signedKey,
      signedPdf,
      "application/pdf",
    );

    // Still conditional on a non-terminal status: a void or decline applied
    // while the PDF was archiving must not be overwritten with COMPLETE.
    const completed = await prisma.contract.updateMany({
      where: {
        id: envelope.contractId,
        signedPdfArchiveClaimedAt: now,
        status: { notIn: [...TERMINAL_STATUSES] },
      },
      data: {
        status: "COMPLETE",
        docusignStatus: envelope.docusignStatus,
        // The signed PDF gets its own columns. Writing it over s3Key would
        // drop the database reference to the generated PDF while the object
        // stayed in the bucket.
        signedS3Key: stored.key,
        signedS3Bucket: stored.bucket,
        signedPdfArchiveClaimedAt: null,
        completedAt: envelope.completedAt ?? now,
      },
    });
    if (completed.count === 0) {
      // A later delivery took over an expired claim and owns completion now,
      // or the envelope was voided or declined while the PDF was archiving.
      return { status: "in-progress" };
    }

    // Best effort, both: the contract is complete either way.
    await Promise.all([
      envelope.clientSignedAt &&
        prisma.contract
          .updateMany({
            where: { id: envelope.contractId, clientSignedAt: null },
            data: { clientSignedAt: envelope.clientSignedAt },
          })
          .catch((error: unknown) => {
            console.error(
              "Failed to store the client signed date",
              errorMessage(error),
            );
          }),
      resolveArchiveFailures(envelope.contractId),
    ]);
    return { status: "completed", s3Key: stored.key };
  } catch (error: unknown) {
    // Message only: SDK errors can carry request headers (bearer tokens).
    console.error(
      "Failed to archive signed PDF",
      errorMessage(error),
    );
    await Promise.all([
      prisma.contract
        .updateMany({
          where: { id: envelope.contractId, signedPdfArchiveClaimedAt: now },
          data: { signedPdfArchiveClaimedAt: null },
        })
        .catch((releaseError: unknown) => {
          console.error("Failed to release the signed PDF archive claim", releaseError);
        }),
      // Shown on admin Today (Signals) until this contract archives.
      recordIntegrationEvent({
        source: "CONTRACT_PDF_ARCHIVE",
        ok: false,
        contractId: envelope.contractId,
        detail: errorMessage(error),
      }),
    ]);
    return { status: "archive-failed" };
  }
}
