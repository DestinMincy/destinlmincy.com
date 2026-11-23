import { CLIENT_VISIBLE_CONTRACT_STATUSES } from "@/lib/contracts/visibility";
import { prisma } from "@/lib/db/client";

/**
 * Authorized lookup of a contract PDF's private S3 key.
 *
 * The bucket stays private: callers never supply a key and never receive a
 * bucket name. A caller picks only *which document* they want ("generated" or
 * "signed"), and the key itself is read from the contract row. Object-key
 * selection stays entirely server-side, so no caller can walk the bucket by
 * crafting a key.
 */

export const CONTRACT_DOCUMENT_KINDS = ["generated", "signed"] as const;

export type ContractDocumentKind = (typeof CONTRACT_DOCUMENT_KINDS)[number];

/** Validates the `doc` query parameter. Unknown values are rejected. */
export function parseContractDocumentKind(
  value: string | null | undefined,
): ContractDocumentKind | null {
  return CONTRACT_DOCUMENT_KINDS.includes(value as ContractDocumentKind)
    ? (value as ContractDocumentKind)
    : null;
}

export interface ContractDownloadRequest {
  contractId: string;
  kind: ContractDocumentKind;
  /** True only for a verified admin from the server-side allowlist. */
  isAdmin: boolean;
  /**
   * The relationship the caller belongs to, from a server-side membership
   * lookup. `null` when the caller has no active membership.
   */
  clientRelationshipId: string | null;
}

export type ContractDownloadResolution =
  | { status: "ok"; key: string }
  /**
   * The contract does not exist, the caller may not read it (another
   * relationship's, or one not yet sent to the client), or the requested
   * document has not been stored. They all collapse into one result so the
   * response cannot be used to probe which contracts exist.
   */
  | { status: "not-found" };

/**
 * Resolves the S3 key for a contract document the caller is allowed to read.
 *
 * Authorization is enforced in the query itself rather than by filtering
 * afterwards: a non-admin caller's lookup is scoped to their own relationship,
 * so a contract outside it simply does not match.
 */
export async function resolveContractDownload(
  request: ContractDownloadRequest,
): Promise<ContractDownloadResolution> {
  const { contractId, kind, isAdmin, clientRelationshipId } = request;

  // A non-admin with no membership has nothing to scope the read to.
  if (!isAdmin && !clientRelationshipId) {
    return { status: "not-found" };
  }

  const contract = await prisma.contract.findFirst({
    // An admin may read any relationship's contract; everyone else is pinned
    // to their own, and only once it has been sent: an unsent contract
    // (DRAFT, GENERATED) answers "not found", so a client cannot tell it
    // exists. `clientRelationshipId` is non-null here for non-admins.
    where: isAdmin
      ? { id: contractId }
      : {
          id: contractId,
          clientRelationshipId: clientRelationshipId!,
          status: { in: [...CLIENT_VISIBLE_CONTRACT_STATUSES] },
        },
    select: { s3Key: true, signedS3Key: true },
  });

  if (!contract) {
    return { status: "not-found" };
  }

  const key = kind === "signed" ? contract.signedS3Key : contract.s3Key;
  if (!key) {
    return { status: "not-found" };
  }

  return { status: "ok", key };
}

/**
 * Whether the private storage needed to presign a download is configured.
 * Checked before presigning so an unconfigured environment answers "service
 * unavailable" instead of surfacing an SDK error.
 */
export function isPrivateStorageConfigured(): boolean {
  return Boolean(process.env.AWS_REGION && process.env.S3_PRIVATE_BUCKET);
}
