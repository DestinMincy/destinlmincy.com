import { prisma } from "@/lib/db/client";
import { isPendingEnvelopeId } from "@/lib/docusign/workflow";
import { reminderCoolingDown, reminderCutoff } from "@/lib/reminders";

/**
 * Admin "Resend" for a contract out for signature (Unit 17 R6).
 *
 * The 24-hour rule is enforced here, not only in the UI. The reminder is
 * claimed first with a conditional update (`lastReminderAt` empty or older
 * than 24 hours), so two clicks, two tabs or a forged request can never send
 * twice inside the window. Only the request that won the claim reaches
 * DocuSign. If DocuSign then fails, the claim is rolled back so the admin can
 * try again straight away.
 */

export interface ResendContractDependencies {
  /** Asks DocuSign to send the envelope again (`resendEnvelope` in the client). */
  resendEnvelope: (envelopeId: string) => Promise<void>;
}

export type ResendContractResult =
  | { status: "contract-missing" }
  /** Only a contract out for signature, with a real envelope, can be resent. */
  | { status: "not-out-for-signature" }
  /** A reminder already went out in the last 24 hours. Nothing was sent. */
  | { status: "cooling-down"; lastReminderAt: Date | null }
  | { status: "resent"; reminderCount: number; lastReminderAt: Date };

export async function resendContract(
  clientRelationshipId: string,
  contractId: string,
  dependencies: ResendContractDependencies,
  now: Date = new Date(),
): Promise<ResendContractResult> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, clientRelationshipId },
    select: {
      id: true,
      status: true,
      docusignEnvelopeId: true,
      lastReminderAt: true,
      reminderCount: true,
    },
  });

  if (!contract) return { status: "contract-missing" };
  const envelopeId = contract.docusignEnvelopeId;
  if (
    contract.status !== "SENT_FOR_SIGNING" ||
    !envelopeId ||
    isPendingEnvelopeId(envelopeId)
  ) {
    return { status: "not-out-for-signature" };
  }
  if (reminderCoolingDown(contract.lastReminderAt, now)) {
    return { status: "cooling-down", lastReminderAt: contract.lastReminderAt };
  }

  // The claim. Conditional on the status and envelope just read and on the
  // 24-hour window, so only one request can win it.
  const claimed = await prisma.contract.updateMany({
    where: {
      id: contract.id,
      clientRelationshipId,
      status: "SENT_FOR_SIGNING",
      docusignEnvelopeId: envelopeId,
      OR: [{ lastReminderAt: null }, { lastReminderAt: { lte: reminderCutoff(now) } }],
    },
    data: { lastReminderAt: now, reminderCount: { increment: 1 } },
  });
  if (claimed.count === 0) {
    return { status: "cooling-down", lastReminderAt: null };
  }

  try {
    await dependencies.resendEnvelope(envelopeId);
  } catch (error: unknown) {
    // Roll back only this request's claim (matched on its own timestamp).
    await prisma.contract
      .updateMany({
        where: { id: contract.id, lastReminderAt: now },
        data: {
          lastReminderAt: contract.lastReminderAt,
          reminderCount: { decrement: 1 },
        },
      })
      .catch((rollbackError: unknown) => {
        console.error(
          "Failed to roll back a contract resend claim",
          rollbackError instanceof Error ? rollbackError.message : String(rollbackError),
        );
      });
    throw error;
  }

  return {
    status: "resent",
    reminderCount: contract.reminderCount + 1,
    lastReminderAt: now,
  };
}
