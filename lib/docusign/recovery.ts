import { prisma } from "@/lib/db/client";
import {
  completeSignedContract,
  type CompletionDependencies,
} from "@/lib/docusign/completion";
import {
  type ClientSignerState,
  hasClientSigned,
  mapEnvelopeStatus,
} from "@/lib/docusign/envelope-state";
import {
  applyInProgressEnvelope,
  applyUnmappedEnvelopeStatus,
  applyVoidedEnvelope,
  isTerminalStatus,
} from "@/lib/docusign/progress";
import { firstSentAt, isPendingEnvelopeId } from "@/lib/docusign/workflow";
import { queueNotification } from "@/lib/notifications/dispatch";
import { notifyContractSent } from "@/lib/notifications/events";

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
  /** When the envelope completed, when DocuSign reports it. */
  completedAt?: Date | null;
}

export interface RecoveryDependencies {
  /**
   * Finds envelopes DocuSign holds for this contract, matched on the
   * `appContractId` custom field. Returning an empty array must mean
   * "DocuSign has no envelope for this contract", not "the lookup failed":
   * a failed lookup has to throw, or recovery would release a claim for an
   * envelope that exists. `claimedAt` is the earliest the send can have
   * happened, which bounds the search.
   */
  findEnvelopesForContract: (
    contractId: string,
    claimedAt: Date,
  ) => Promise<DocuSignEnvelopeSummary[]>;
  /** Reads one envelope's current status. */
  getEnvelopeStatus: (envelopeId: string) => Promise<DocuSignEnvelopeSummary>;
  /**
   * Reads the envelope's client signer (recipient "1") through DocuSign's
   * `listRecipients`. The envelope status stays "sent"/"delivered" until both
   * parties sign, so this is what tells CLIENT_SIGNED from SENT_FOR_SIGNING.
   * Null means the envelope has no such recipient.
   */
  getClientSigner: (envelopeId: string) => Promise<ClientSignerState | null>;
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
      createdAt: true,
      sentAt: true,
    },
  });

  if (!contract) return { status: "contract-missing" };
  if (!isPendingEnvelopeId(contract.docusignEnvelopeId)) {
    return { status: "not-pending" };
  }

  const claimedAt = contract.docusignSendClaimedAt;
  // A claim with no timestamp is stale. `sendContractToDocuSign` clears the
  // timestamp when a send fails without proving that no envelope was
  // created, so that claim is checked against DocuSign straight away. (Rows
  // from before the column existed read the same way.)
  const claimAgeMs = claimedAt ? now.getTime() - claimedAt.getTime() : Infinity;
  if (claimAgeMs < SEND_CLAIM_STALE_AFTER_MS) {
    return { status: "claim-active", claimedAt };
  }

  // Ask DocuSign before touching the claim. A throw propagates, deliberately:
  // releasing a claim on a failed lookup is what would create a duplicate.
  const envelopes = await dependencies.findEnvelopesForContract(
    contract.id,
    claimedAt ?? contract.createdAt,
  );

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
    if (!(await adoptEnvelope(clientRelationshipId, contract, claimId, envelope, now))) {
      return { status: "not-pending" };
    }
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

/**
 * Pulls an envelope's current status from DocuSign and applies it, for when
 * webhook delivery failed.
 *
 * The protections the webhook path relies on are preserved here:
 *
 * - A COMPLETE or VOIDED contract is never walked backwards, and a
 *   CLIENT_SIGNED contract never returns to SENT_FOR_SIGNING.
 * - COMPLETE is written only by `completeSignedContract`, which archives the
 *   signed PDF first and leaves the contract open if archival fails.
 *
 * An envelope that is still "sent"/"delivered" is read one level deeper: the
 * client signer's own status (`getClientSigner`, DocuSign `listRecipients`)
 * decides between SENT_FOR_SIGNING and CLIENT_SIGNED.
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
  if (isTerminalStatus(contract.status)) {
    return { status: "already-final", contractStatus: contract.status };
  }

  // Read together. A failed signer read is held, not thrown, until the
  // envelope status says whether the signer is needed.
  const [envelope, signerRead] = await Promise.all([
    dependencies.getEnvelopeStatus(contract.docusignEnvelopeId),
    dependencies.getClientSigner(contract.docusignEnvelopeId).then(
      (signer) => ({ ok: true as const, signer }),
      (error: unknown) => ({ ok: false as const, error }),
    ),
  ]);
  const mapped = mapEnvelopeStatus(envelope.status);

  if (!mapped) {
    await applyUnmappedEnvelopeStatus(contract.id, envelope.status);
    return { status: "unmapped", docusignStatus: envelope.status };
  }

  if (mapped === "COMPLETE") {
    if (!dependencies.completion) {
      return {
        status: "archive-incomplete",
        reason: "Signed PDF archival is not configured.",
      };
    }
    // The client's signed date is a nicety here, so a failed recipient read
    // must not stop a completed envelope from being archived.
    const signer = signerRead.ok ? signerRead.signer : null;
    // Archival owns the COMPLETE write, so a failed download or upload leaves
    // the contract open and retryable rather than falsely complete.
    const result = await completeSignedContract(
      {
        contractId: contract.id,
        clientRelationshipId,
        envelopeId: contract.docusignEnvelopeId,
        docusignStatus: envelope.status,
        completedAt: envelope.completedAt ?? null,
        clientSignedAt: hasClientSigned(signer) ? (signer?.signedAt ?? null) : null,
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

  if (mapped === "VOIDED") {
    await applyVoidedEnvelope(contract.id, envelope.status);
    return {
      status: "updated",
      contractStatus: "VOIDED",
      docusignStatus: envelope.status,
    };
  }

  // Still out for signature: the client signer decides the status. A failed
  // read throws, so nothing is written on a guess.
  if (!signerRead.ok) throw signerRead.error;
  const outcome = await applyInProgressEnvelope(contract.id, {
    docusignStatus: envelope.status,
    signer: signerRead.signer,
  });
  return {
    status: "updated",
    // "unchanged" means the contract was already at least this far along.
    contractStatus: outcome === "unchanged" ? contract.status : outcome,
    docusignStatus: envelope.status,
  };
}

/**
 * Points a contract at the envelope DocuSign created for it. The write is
 * conditional on `heldEnvelopeId`, the value the caller read (a pending claim
 * or null), so a concurrent send or adoption wins; false means it did.
 *
 * It also sends the "contract sent" email for a send the app never saw
 * finish (Unit 17): a normal send emails the signer from
 * `sendContractToDocuSign`, and an adopted envelope went out without that
 * step ever running. Only after winning the write, and only when the contract
 * had no `sentAt` before, so the email goes out exactly once.
 */
async function adoptEnvelope(
  clientRelationshipId: string,
  contract: { id: string; sentAt: Date | null },
  heldEnvelopeId: string | null,
  envelope: DocuSignEnvelopeSummary,
  now: Date,
): Promise<boolean> {
  const adopted = await prisma.contract.updateMany({
    where: { id: contract.id, clientRelationshipId, docusignEnvelopeId: heldEnvelopeId },
    data: {
      docusignEnvelopeId: envelope.envelopeId,
      docusignStatus: envelope.status,
      status: "SENT_FOR_SIGNING",
      docusignSendClaimedAt: null,
      ...firstSentAt(contract.sentAt, now),
    },
  });
  if (adopted.count === 0) return false;
  if (!contract.sentAt) {
    queueNotification("contract sent", () =>
      notifyContractSent(clientRelationshipId, contract.id),
    );
  }
  return true;
}

export type CheckSendResult =
  /** The contract held a pending claim; this is what recovering it found. */
  | { kind: "recovered"; result: RecoverSendResult }
  /** The contract has an envelope; this is what syncing its status found. */
  | { kind: "reconciled"; result: ReconcileStatusResult }
  /**
   * No claim and no envelope id were stored, but DocuSign holds exactly one
   * envelope for this contract. It was adopted.
   */
  | { kind: "adopted"; envelopeId: string; docusignStatus: string }
  /** DocuSign has no envelope for this contract. It is safe to send. */
  | { kind: "no-envelope" }
  | { kind: "ambiguous"; envelopeIds: string[] }
  | { kind: "contract-missing" };

/**
 * A19 "Check status", for a send DocuSign did not confirm. Whatever state the
 * failed send left behind, this asks DocuSign what exists before anything is
 * sent again:
 *
 * - a pending claim goes through `recoverInterruptedSend`;
 * - a stored envelope id goes through `reconcileContractStatus`;
 * - nothing stored (the send released its claim after an error) is checked
 *   against DocuSign by the `appContractId` custom field, and a lone envelope
 *   is adopted so a resend cannot create a second one.
 */
export async function checkSendStatus(
  clientRelationshipId: string,
  contractId: string,
  dependencies: RecoveryDependencies,
  now: Date = new Date(),
): Promise<CheckSendResult> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, clientRelationshipId },
    select: { id: true, docusignEnvelopeId: true, createdAt: true, sentAt: true },
  });
  if (!contract) return { kind: "contract-missing" };

  if (isPendingEnvelopeId(contract.docusignEnvelopeId)) {
    return {
      kind: "recovered",
      result: await recoverInterruptedSend(
        clientRelationshipId,
        contractId,
        dependencies,
        now,
      ),
    };
  }
  if (contract.docusignEnvelopeId) {
    return {
      kind: "reconciled",
      result: await reconcileContractStatus(
        clientRelationshipId,
        contractId,
        dependencies,
      ),
    };
  }

  // A throw propagates, as in recovery: "no envelope" must come from
  // DocuSign, never from a failed lookup. No claim time is stored here, and
  // no send can predate the contract.
  const envelopes = await dependencies.findEnvelopesForContract(
    contract.id,
    contract.createdAt,
  );
  if (envelopes.length === 0) return { kind: "no-envelope" };
  if (envelopes.length > 1) {
    return {
      kind: "ambiguous",
      envelopeIds: envelopes.map((envelope) => envelope.envelopeId),
    };
  }

  const envelope = envelopes[0]!;
  // Conditional on the empty envelope id that was read, so a send that
  // started meanwhile keeps its claim.
  if (!(await adoptEnvelope(clientRelationshipId, contract, null, envelope, now))) {
    // Another request sent or adopted it first; report what is there now.
    return checkSendStatus(clientRelationshipId, contractId, dependencies, now);
  }
  return {
    kind: "adopted",
    envelopeId: envelope.envelopeId,
    docusignStatus: envelope.status,
  };
}
