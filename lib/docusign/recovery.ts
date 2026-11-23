import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import {
  completeSignedContract,
  type CompletionDependencies,
} from "@/lib/docusign/completion";
import { firstSentAt, isPendingEnvelopeId } from "@/lib/docusign/workflow";

/**
 * Admin recovery for DocuSign sends and envelope status (Unit 08).
 *
 * Two failures are handled here, both of which previously left a contract
 * stuck with no in-app way out:
 *
 * 1. **An interrupted send.** `sendContractToDocuSign` claims the contract by
 *    writing `pending:<uuid>` into `docusignEnvelopeId` before calling
 *    DocuSign. If the process dies between the claim and the write-back, the
 *    contract reads as already sent forever.
 * 2. **A lost webhook.** DocuSign Connect can exhaust its retries, leaving a
 *    contract's status behind the envelope's real state.
 *
 * The rule that shapes the design: an abandoned claim is *not* proof that no
 * envelope exists. DocuSign may have created one before the crash. So
 * recovery never just clears a claim and lets a resend happen. It asks
 * DocuSign first, matching on the `appContractId` custom field the send
 * stamps onto every envelope, and only releases the claim when DocuSign
 * confirms no envelope was created. Duplicate-send protection stays intact:
 * either the real envelope is adopted, or the claim is released after the
 * provider says there is nothing to adopt, or nothing changes.
 */

/**
 * How long a pending claim must sit before it is treated as abandoned. Long
 * enough that a slow but live send is never stolen out from under itself.
 */
export const SEND_CLAIM_STALE_AFTER_MS = 10 * 60 * 1000;

/** An envelope DocuSign reports for a contract. */
export interface DocuSignEnvelopeSummary {
  envelopeId: string;
  status: string;
}

export interface RecoveryDependencies {
  /**
   * Finds envelopes DocuSign holds for this contract, matched on the
   * `appContractId` custom field. Returning an empty array must mean
   * "DocuSign has no envelope for this contract", not "the lookup failed":
   * a failed lookup has to throw, or recovery would release a claim for an
   * envelope that exists.
   */
  findEnvelopesForContract: (
    contractId: string,
  ) => Promise<DocuSignEnvelopeSummary[]>;
  /** Reads one envelope's current status. */
  getEnvelopeStatus: (envelopeId: string) => Promise<DocuSignEnvelopeSummary>;
  /** Archival dependencies, used when reconciliation finds a completed envelope. */
  completion?: CompletionDependencies;
}

export type RecoverSendResult =
  /** No contract matched the id in this relationship. */
  | { status: "contract-missing" }
  /** The contract is not holding a pending claim, so there is nothing to recover. */
  | { status: "not-pending" }
  /** The claim is recent enough that a send may still be running. */
  | { status: "claim-active"; claimedAt: Date | null }
  /** DocuSign had created an envelope; the contract now points at it. */
  | { status: "envelope-adopted"; envelopeId: string; docusignStatus: string }
  /** DocuSign confirmed no envelope exists; the claim was released. */
  | { status: "claim-released" }
  /**
   * DocuSign reports more than one envelope for this contract. Adopting one
   * arbitrarily could archive the wrong document, so this needs a human.
   */
  | { status: "ambiguous"; envelopeIds: string[] };

/**
 * Reconciles a contract stuck on a pending send claim.
 *
 * Call this only for an admin-authorized request: it mutates contract state.
 */
export async function recoverInterruptedSend(
  clientRelationshipId: string,
  contractId: string,
  dependencies: RecoveryDependencies,
  now: Date = new Date(),
): Promise<RecoverSendResult> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, clientRelationshipId },
    select: {
      id: true,
      docusignEnvelopeId: true,
      docusignSendClaimedAt: true,
      sentAt: true,
    },
  });

  if (!contract) return { status: "contract-missing" };
  if (!isPendingEnvelopeId(contract.docusignEnvelopeId)) {
    return { status: "not-pending" };
  }

  const claimedAt = contract.docusignSendClaimedAt;
  // A claim with no timestamp predates the column and is treated as stale:
  // the migration backfilled rows that were pending at the time, so a null
  // here is an older record.
  const claimAgeMs = claimedAt ? now.getTime() - claimedAt.getTime() : Infinity;
  if (claimAgeMs < SEND_CLAIM_STALE_AFTER_MS) {
    return { status: "claim-active", claimedAt };
  }

  // Ask DocuSign before touching the claim. A throw propagates, deliberately:
  // releasing a claim on a failed lookup is what would create a duplicate.
  const envelopes = await dependencies.findEnvelopesForContract(contract.id);

  if (envelopes.length > 1) {
    return {
      status: "ambiguous",
      envelopeIds: envelopes.map((envelope) => envelope.envelopeId),
    };
  }

  const claimId = contract.docusignEnvelopeId as string;

  if (envelopes.length === 1) {
    const envelope = envelopes[0]!;
    // Conditional on the claim that was read, so a concurrent finalize wins
    // instead of being overwritten.
    const adopted = await prisma.contract.updateMany({
      where: { id: contract.id, docusignEnvelopeId: claimId },
      data: {
        docusignEnvelopeId: envelope.envelopeId,
        docusignStatus: envelope.status,
        status: "SENT_FOR_SIGNING",
        docusignSendClaimedAt: null,
        ...firstSentAt(contract.sentAt, now),
      },
    });
    if (adopted.count === 0) return { status: "not-pending" };
    return {
      status: "envelope-adopted",
      envelopeId: envelope.envelopeId,
      docusignStatus: envelope.status,
    };
  }

  // DocuSign has no envelope for this contract, so the send never reached it.
  const released = await prisma.contract.updateMany({
    where: { id: contract.id, docusignEnvelopeId: claimId },
    data: { docusignEnvelopeId: null, docusignSendClaimedAt: null },
  });
  if (released.count === 0) return { status: "not-pending" };
  return { status: "claim-released" };
}

export type ReconcileStatusResult =
  | { status: "contract-missing" }
  /** The contract has no real envelope id to reconcile against. */
  | { status: "not-sent" }
  /** The contract is still holding a pending claim; recover the send first. */
  | { status: "send-pending" }
  /** The contract was already COMPLETE or VOIDED; nothing was changed. */
  | { status: "already-final"; contractStatus: string }
  /** The envelope's status was applied to the contract. */
  | { status: "updated"; contractStatus: string; docusignStatus: string }
  /** DocuSign reports a status the app does not map; only the raw status was stored. */
  | { status: "unmapped"; docusignStatus: string }
  /** The envelope is complete and the signed PDF is now archived. */
  | { status: "completed" }
  /** Archival could not run or did not finish; the contract stays open. */
  | { status: "archive-incomplete"; reason: string };

/** The same mapping the Connect webhook uses. */
export function mapEnvelopeStatus(
  docusignStatus: string,
): "SENT_FOR_SIGNING" | "COMPLETE" | "VOIDED" | null {
  switch (docusignStatus.toLowerCase()) {
    case "sent":
    case "delivered":
      return "SENT_FOR_SIGNING";
    case "completed":
      return "COMPLETE";
    case "voided":
    case "declined":
      return "VOIDED";
    default:
      return null;
  }
}

const TERMINAL_CONTRACT_STATUSES = ["COMPLETE", "VOIDED"] as const;

/**
 * Pulls an envelope's current status from DocuSign and applies it, for when
 * webhook delivery failed.
 *
 * The protections the webhook path relies on are preserved here:
 *
 * - A COMPLETE or VOIDED contract is never walked backwards.
 * - COMPLETE is written only by `completeSignedContract`, which archives the
 *   signed PDF first and leaves the contract open if archival fails.
 */
export async function reconcileContractStatus(
  clientRelationshipId: string,
  contractId: string,
  dependencies: RecoveryDependencies,
): Promise<ReconcileStatusResult> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, clientRelationshipId },
    select: { id: true, status: true, docusignEnvelopeId: true },
  });

  if (!contract) return { status: "contract-missing" };
  if (!contract.docusignEnvelopeId) return { status: "not-sent" };
  if (isPendingEnvelopeId(contract.docusignEnvelopeId)) {
    return { status: "send-pending" };
  }
  if ((TERMINAL_CONTRACT_STATUSES as readonly string[]).includes(contract.status)) {
    return { status: "already-final", contractStatus: contract.status };
  }

  const envelope = await dependencies.getEnvelopeStatus(
    contract.docusignEnvelopeId,
  );
  const mapped = mapEnvelopeStatus(envelope.status);

  if (!mapped) {
    await updateUnlessTerminal(contract.id, {
      docusignStatus: envelope.status,
    });
    return { status: "unmapped", docusignStatus: envelope.status };
  }

  if (mapped === "COMPLETE") {
    if (!dependencies.completion) {
      return {
        status: "archive-incomplete",
        reason: "Signed PDF archival is not configured.",
      };
    }
    // Archival owns the COMPLETE write, so a failed download or upload leaves
    // the contract open and retryable rather than falsely complete.
    const result = await completeSignedContract(
      {
        contractId: contract.id,
        clientRelationshipId,
        envelopeId: contract.docusignEnvelopeId,
        docusignStatus: envelope.status,
      },
      dependencies.completion,
    );
    switch (result.status) {
      case "completed":
      case "already-complete":
        return { status: "completed" };
      case "in-progress":
        return {
          status: "archive-incomplete",
          reason: "Another delivery is archiving the signed PDF right now.",
        };
      case "storage-not-configured":
        return {
          status: "archive-incomplete",
          reason: "Private document storage is not configured.",
        };
      case "archive-failed":
        return {
          status: "archive-incomplete",
          reason: "The signed PDF could not be downloaded or stored.",
        };
    }
  }

  await updateUnlessTerminal(contract.id, {
    status: mapped,
    docusignStatus: envelope.status,
  });
  return {
    status: "updated",
    contractStatus: mapped,
    docusignStatus: envelope.status,
  };
}

/**
 * The terminal check above is a read; a concurrent completion can commit
 * between it and this write. Re-checking in the `where` stops a stale
 * "sent"/"delivered" reconciliation from regressing a COMPLETE contract.
 */
async function updateUnlessTerminal(
  contractId: string,
  data: { status?: "SENT_FOR_SIGNING" | "VOIDED"; docusignStatus: string },
): Promise<void> {
  await prisma.contract.updateMany({
    where: { id: contractId, status: { notIn: [...TERMINAL_CONTRACT_STATUSES] } },
    data: data satisfies Pick<
      Prisma.ContractUncheckedUpdateManyInput,
      keyof typeof data
    >,
  });
}
