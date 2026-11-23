import { prisma } from "@/lib/db/client";
import { reminderCoolingDown, reminderCutoff } from "@/lib/reminders";

import type { DeliveryResult } from "./events";
import { sendMilestoneReviewEmails, sendPaymentEmails } from "./events";

/**
 * Admin "Send reminder" (payment gates) and "Nudge" (milestones), Unit 17 R9.
 *
 * Same rule as the contract Resend (`lib/docusign/resend.ts`): one reminder
 * per 24 hours, enforced here. The reminder is claimed first with a
 * conditional update on `lastReminderAt`, so two clicks, two tabs or a forged
 * request can never email twice inside the window. If no email went out
 * (SES not configured, every send failed, or no active client user), the
 * claim is rolled back so the admin can try again straight away.
 */

export type ReminderClaimResult =
  | { status: "missing" }
  /** The item is not waiting on the client (or the gate has no Stripe link). */
  | { status: "not-waiting" }
  /** A reminder already went out in the last 24 hours. Nothing was sent. */
  | { status: "cooling-down" }
  /** The claim was rolled back: nothing was sent. */
  | { status: "not-sent"; reason: Exclude<DeliveryResult["status"], "sent"> }
  | { status: "sent"; reminderCount: number; lastReminderAt: Date; projectId: string | null };

async function sendOrFail(send: () => Promise<DeliveryResult>): Promise<DeliveryResult> {
  try {
    return await send();
  } catch (error: unknown) {
    console.error(
      "Failed to send a reminder email",
      error instanceof Error ? error.message : String(error),
    );
    return { status: "failed" };
  }
}

function logRollbackFailure(error: unknown): void {
  console.error(
    "Failed to roll back a reminder claim",
    error instanceof Error ? error.message : String(error),
  );
}

export async function remindPaymentGate(
  clientRelationshipId: string,
  paymentGateId: string,
  now: Date = new Date(),
): Promise<ReminderClaimResult> {
  const gate = await prisma.paymentGate.findFirst({
    where: { id: paymentGateId, clientRelationshipId },
    select: {
      id: true,
      status: true,
      stripeUrl: true,
      projectId: true,
      label: true,
      amount: true,
      currency: true,
      dueDate: true,
      lastReminderAt: true,
      reminderCount: true,
    },
  });
  if (!gate) return { status: "missing" };
  if (gate.status !== "ATTACHED" || !gate.stripeUrl) return { status: "not-waiting" };
  if (reminderCoolingDown(gate.lastReminderAt, now)) return { status: "cooling-down" };

  const claimed = await prisma.paymentGate.updateMany({
    where: {
      id: gate.id,
      clientRelationshipId,
      status: "ATTACHED",
      stripeUrl: { not: null },
      OR: [{ lastReminderAt: null }, { lastReminderAt: { lte: reminderCutoff(now) } }],
    },
    data: { lastReminderAt: now, reminderCount: { increment: 1 } },
  });
  if (claimed.count === 0) return { status: "cooling-down" };

  const result = await sendOrFail(() =>
    sendPaymentEmails(clientRelationshipId, gate, "reminder"),
  );
  if (result.status !== "sent") {
    // Roll back only this request's claim (matched on its own timestamp).
    await prisma.paymentGate
      .updateMany({
        where: { id: gate.id, lastReminderAt: now },
        data: { lastReminderAt: gate.lastReminderAt, reminderCount: { decrement: 1 } },
      })
      .catch(logRollbackFailure);
    return { status: "not-sent", reason: result.status };
  }

  return {
    status: "sent",
    reminderCount: gate.reminderCount + 1,
    lastReminderAt: now,
    projectId: gate.projectId,
  };
}

/**
 * The milestone claim and its rollback are raw SQL on purpose. A Prisma write
 * bumps `updatedAt` (`@updatedAt`), and `Milestone.updatedAt` is the
 * optimistic-concurrency token of the milestone edit form
 * (`updateMilestone`): a nudge must not make an open edit form report that
 * the milestone changed. Each is one conditional UPDATE, so the claim stays
 * atomic, and neither touches `updatedAt`. Payment gates and contracts have
 * no such token, so their claims stay on Prisma.
 *
 * Both return the number of rows written (0 or 1).
 */
function claimMilestoneReminder(
  milestoneId: string,
  clientRelationshipId: string,
  now: Date,
): Promise<number> {
  return prisma.$executeRaw`
    UPDATE "milestones"
    SET "lastReminderAt" = ${now}::timestamp,
        "reminderCount" = "reminderCount" + 1
    WHERE "id" = ${milestoneId}
      AND "clientRelationshipId" = ${clientRelationshipId}
      AND "status" = 'READY_FOR_REVIEW'
      AND "approvalRequired" = true
      AND ("lastReminderAt" IS NULL OR "lastReminderAt" <= ${reminderCutoff(now)}::timestamp)`;
}

/** Undoes only the claim made at `claimedAt` (matched on its own timestamp). */
function releaseMilestoneReminder(
  milestoneId: string,
  claimedAt: Date,
  previousReminderAt: Date | null,
): Promise<number> {
  return prisma.$executeRaw`
    UPDATE "milestones"
    SET "lastReminderAt" = ${previousReminderAt}::timestamp,
        "reminderCount" = "reminderCount" - 1
    WHERE "id" = ${milestoneId}
      AND "lastReminderAt" = ${claimedAt}::timestamp`;
}

export async function nudgeMilestone(
  clientRelationshipId: string,
  milestoneId: string,
  now: Date = new Date(),
): Promise<ReminderClaimResult> {
  const milestone = await prisma.milestone.findFirst({
    where: { id: milestoneId, clientRelationshipId },
    select: {
      id: true,
      status: true,
      approvalRequired: true,
      title: true,
      projectId: true,
      project: { select: { name: true } },
      lastReminderAt: true,
      reminderCount: true,
    },
  });
  if (!milestone) return { status: "missing" };
  if (milestone.status !== "READY_FOR_REVIEW" || !milestone.approvalRequired) {
    return { status: "not-waiting" };
  }
  if (reminderCoolingDown(milestone.lastReminderAt, now)) return { status: "cooling-down" };

  const claimed = await claimMilestoneReminder(milestone.id, clientRelationshipId, now);
  if (claimed === 0) return { status: "cooling-down" };

  const result = await sendOrFail(() =>
    sendMilestoneReviewEmails(clientRelationshipId, milestone, "reminder"),
  );
  if (result.status !== "sent") {
    await releaseMilestoneReminder(milestone.id, now, milestone.lastReminderAt).catch(
      logRollbackFailure,
    );
    return { status: "not-sent", reason: result.status };
  }

  return {
    status: "sent",
    reminderCount: milestone.reminderCount + 1,
    lastReminderAt: now,
    projectId: milestone.projectId,
  };
}
