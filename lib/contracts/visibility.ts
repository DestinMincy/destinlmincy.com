import type { ContractStatus } from "@/lib/generated/prisma/enums";

/**
 * The contract statuses a client may see (owner decision, Unit 17).
 *
 * A contract exists for the client from the moment it is sent for signature.
 * DRAFT and GENERATED contracts are the admin's working copies: the portal
 * never lists them, and a non-admin download answers "not found" for them so
 * their existence is not revealed. Admin access is unchanged.
 */
export const CLIENT_VISIBLE_CONTRACT_STATUSES = [
  "SENT_FOR_SIGNING",
  "CLIENT_SIGNED",
  "COMPLETE",
  "VOIDED",
] as const satisfies readonly ContractStatus[];

export function isClientVisibleContractStatus(status: ContractStatus): boolean {
  return (CLIENT_VISIBLE_CONTRACT_STATUSES as readonly ContractStatus[]).includes(
    status,
  );
}
