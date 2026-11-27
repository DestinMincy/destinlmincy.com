/**
 * How a DocuSign envelope's state reads as a contract status (Unit 08). Pure:
 * no database and no DocuSign SDK, so the client, the Connect webhook and
 * admin "Sync status" can all share it.
 *
 * An envelope has two signers: the client (recipient "1", routing order 1)
 * and the admin countersigner (recipient "2"). The envelope itself stays
 * "sent" or "delivered" from the first send until both have signed, so the
 * envelope status alone cannot say the client is done. That comes from the
 * client signer's own recipient status:
 *
 *   envelope sent/delivered, client not signed  -> SENT_FOR_SIGNING
 *   envelope sent/delivered, client signed      -> CLIENT_SIGNED
 *   envelope completed                          -> COMPLETE (after archival)
 *   envelope voided/declined                    -> VOIDED
 */

/**
 * A send that failed before DocuSign was asked to create the envelope (no
 * token, no account), so no envelope can exist and the send claim is safe to
 * release.
 */
export class EnvelopeNotAttemptedError extends Error {}

/** The client signer's `recipientId` and routing order on every envelope. */
export const CLIENT_SIGNER_RECIPIENT_ID = "1";

/** The client signer as DocuSign reports it. */
export interface ClientSignerState {
  /** DocuSign recipient status: created, sent, delivered, signed, completed, declined. */
  status: string;
  /** When the signer signed, if DocuSign said so with an unambiguous time. */
  signedAt: Date | null;
}

/**
 * Whether the client signer has finished. DocuSign reports "signed" the
 * moment the signer signs and "completed" once their part is processed; both
 * mean nothing more is needed from the client.
 */
export function hasClientSigned(
  signer: ClientSignerState | null | undefined,
): boolean {
  const status = signer?.status.trim().toLowerCase();
  return status === "completed" || status === "signed";
}

/** What an envelope status alone says about the contract. */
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

/**
 * Reads a DocuSign timestamp. Only a value that names its own offset ("Z" or
 * "+hh:mm") is trusted: DocuSign's legacy XML sends account-local times with
 * no offset, and guessing the zone could put a signed date on the wrong day.
 */
export function parseDocuSignTimestamp(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}
