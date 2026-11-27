import { prisma } from "@/lib/db/client";
import {
  type ClientSignerState,
  hasClientSigned,
} from "@/lib/docusign/envelope-state";

/**
 * The contract status writes for an envelope that is not complete, shared by
 * the Connect webhook and admin "Sync status" so the two can never disagree.
 * The mapping itself is in `lib/docusign/envelope-state.ts`; COMPLETE is
 * written only by `completeSignedContract`, after archival.
 *
 * Status only moves forward. COMPLETE and VOIDED are final, and a
 * CLIENT_SIGNED contract is never walked back to SENT_FOR_SIGNING by a late
 * or recipient-less "sent"/"delivered" notification.
 */

/** Final contract statuses. No DocuSign notification or sync moves a contract out of them. */
export const TERMINAL_STATUSES = ["COMPLETE", "VOIDED"] as const;

export function isTerminalStatus(status: string): boolean {
  return (TERMINAL_STATUSES as readonly string[]).includes(status);
}

export type InProgressOutcome =
  /** The status this call wrote. */
  | "SENT_FOR_SIGNING"
  | "CLIENT_SIGNED"
  /** The contract was already further along; only the raw status was kept. */
  | "unchanged";

/**
 * Applies an envelope that is still out for signature ("sent"/"delivered").
 *
 * Every write re-checks the status in its `where`, so a completion or a
 * client signature that commits between the caller's read and this write is
 * never overwritten. `clientSignedAt` is written once, with the move to
 * CLIENT_SIGNED, and never moved by a redelivery.
 */
export async function applyInProgressEnvelope(
  contractId: string,
  update: { docusignStatus: string; signer: ClientSignerState | null },
  now: Date = new Date(),
): Promise<InProgressOutcome> {
  const clientSigned = hasClientSigned(update.signer);

  const advanced = await prisma.contract.updateMany({
    where: {
      id: contractId,
      status: { notIn: [...TERMINAL_STATUSES, "CLIENT_SIGNED"] },
    },
    data: clientSigned
      ? {
          status: "CLIENT_SIGNED",
          docusignStatus: update.docusignStatus,
          clientSignedAt: update.signer?.signedAt ?? now,
        }
      : { status: "SENT_FOR_SIGNING", docusignStatus: update.docusignStatus },
  });
  if (advanced.count > 0) {
    return clientSigned ? "CLIENT_SIGNED" : "SENT_FOR_SIGNING";
  }

  // Already CLIENT_SIGNED (or final). Keep the raw DocuSign status current
  // for a contract still open, and leave its status and signed date alone.
  await prisma.contract.updateMany({
    where: { id: contractId, status: "CLIENT_SIGNED" },
    data: { docusignStatus: update.docusignStatus },
  });
  return "unchanged";
}

/** Marks a voided or declined envelope. A final contract is left alone. */
export async function applyVoidedEnvelope(
  contractId: string,
  docusignStatus: string,
): Promise<void> {
  await prisma.contract.updateMany({
    where: { id: contractId, status: { notIn: [...TERMINAL_STATUSES] } },
    data: { status: "VOIDED", docusignStatus },
  });
}

/** Stores a DocuSign status the app does not map, without changing the contract status. */
export async function applyUnmappedEnvelopeStatus(
  contractId: string,
  docusignStatus: string,
): Promise<void> {
  await prisma.contract.updateMany({
    where: { id: contractId, status: { notIn: [...TERMINAL_STATUSES] } },
    data: { docusignStatus },
  });
}
