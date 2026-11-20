import { prisma } from "@/lib/db/client";
import { isPendingEnvelopeId } from "@/lib/docusign/workflow";

/**
 * Authorization for portal "Review and sign" (P06): which DocuSign envelope a
 * signed-in client may open for embedded signing.
 *
 * v1 has one designated client signer per contract, so the caller must be an
 * active member of the contract's relationship AND own the signer email. A
 * relationship member who is not the signer gets "not-signer"; DocuSign would
 * otherwise let them sign as someone else.
 */

export interface ClientSigningRequest {
  contractId: string;
  /** From a server-side membership lookup; null when the caller has none. */
  clientRelationshipId: string | null;
  /** The caller's verified primary email from Clerk. */
  callerEmail: string | null;
}

export type ClientSigningResolution =
  | { status: "ok"; envelopeId: string }
  /** Missing, or outside the caller's relationship. One answer for both. */
  | { status: "not-found" }
  /** The contract is not waiting on the client's signature right now. */
  | { status: "not-awaiting" }
  /** The caller is a member but not the contract's designated signer. */
  | { status: "not-signer" };

export async function resolveClientSigning(
  request: ClientSigningRequest,
): Promise<ClientSigningResolution> {
  const { contractId, clientRelationshipId, callerEmail } = request;
  if (!clientRelationshipId) return { status: "not-found" };

  const contract = await prisma.contract.findFirst({
    where: { id: contractId, clientRelationshipId },
    select: { status: true, docusignEnvelopeId: true, signerEmail: true },
  });
  if (!contract) return { status: "not-found" };

  if (
    contract.status !== "SENT_FOR_SIGNING" ||
    !contract.docusignEnvelopeId ||
    isPendingEnvelopeId(contract.docusignEnvelopeId)
  ) {
    return { status: "not-awaiting" };
  }

  const signer = contract.signerEmail?.trim().toLowerCase();
  if (!signer || !callerEmail || callerEmail.trim().toLowerCase() !== signer) {
    return { status: "not-signer" };
  }

  return { status: "ok", envelopeId: contract.docusignEnvelopeId };
}
