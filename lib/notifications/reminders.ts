"use server";

import { errorMessage } from "@/lib/errors";
import { revalidatePath } from "next/cache";

import { getAdminUser } from "@/lib/auth/require-admin";

import type { ReminderClaimResult } from "./reminder-claims";
import { nudgeMilestone, remindPaymentGate } from "./reminder-claims";

/**
 * Admin "Send reminder" for an unpaid invoice and "Nudge" for a milestone
 * waiting on the client's approval (Unit 17 R9). At most once per 24 hours,
 * enforced in `reminder-claims.ts` with an atomic claim before any email.
 */

export interface ReminderState {
  status: "idle" | "success" | "error";
  message?: string;
}

type SentReminder = Extract<ReminderClaimResult, { status: "sent" }>;

const NOT_SENT = "Could not send the email, so nothing was sent. Try again.";

function notSentMessage(
  reason: Extract<ReminderClaimResult, { status: "not-sent" }>["reason"],
): string {
  switch (reason) {
    case "skipped":
      return "Email is not set up (NOTIFY_FROM_EMAIL and AWS_REGION), so nothing was sent.";
    case "no-recipients":
      return "No client user with an active account to email, so nothing was sent.";
    case "failed":
    case "not-applicable":
      return NOT_SENT;
  }
}

/** The admin check, the claim, and the message for each way it can end. */
async function runReminder(
  clientRelationshipId: string,
  claim: () => Promise<ReminderClaimResult>,
  copy: {
    logLabel: string;
    missing: string;
    notWaiting: string;
    coolingDown: string;
    sent: string;
  },
  revalidate: (result: SentReminder) => void,
): Promise<ReminderState> {
  const error = (message: string): ReminderState => ({ status: "error", message });

  const admin = await getAdminUser();
  if (!admin) return error("You are not authorized to do that.");

  let result: ReminderClaimResult;
  try {
    result = await claim();
  } catch (cause: unknown) {
    console.error(copy.logLabel, errorMessage(cause));
    return error(NOT_SENT);
  }

  switch (result.status) {
    case "missing":
      return error(copy.missing);
    case "not-waiting":
      return error(copy.notWaiting);
    case "cooling-down":
      return error(copy.coolingDown);
    case "not-sent":
      return error(notSentMessage(result.reason));
    case "sent":
      revalidatePath("/admin");
      revalidatePath(`/admin/relationships/${clientRelationshipId}`);
      revalidate(result);
      return { status: "success", message: copy.sent };
  }
}

export async function sendPaymentReminderAction(
  clientRelationshipId: string,
  paymentGateId: string,
  _prevState: ReminderState,
  _formData: FormData,
): Promise<ReminderState> {
  return runReminder(
    clientRelationshipId,
    () => remindPaymentGate(clientRelationshipId, paymentGateId),
    {
      logLabel: "Failed to send a payment reminder",
      missing: "Payment not found.",
      notWaiting: "Only an attached invoice with a Stripe link can be reminded.",
      coolingDown: "Already reminded in the last 24 hours. Try again tomorrow.",
      sent: "Reminder sent.",
    },
    () => {
      revalidatePath(`/admin/relationships/${clientRelationshipId}/payment-gates`);
      revalidatePath("/admin/payments");
    },
  );
}

export async function nudgeMilestoneAction(
  clientRelationshipId: string,
  milestoneId: string,
  _prevState: ReminderState,
  _formData: FormData,
): Promise<ReminderState> {
  return runReminder(
    clientRelationshipId,
    () => nudgeMilestone(clientRelationshipId, milestoneId),
    {
      logLabel: "Failed to send a milestone nudge",
      missing: "Milestone not found.",
      notWaiting: "Only a milestone waiting on the client's approval can be nudged.",
      coolingDown: "Already nudged in the last 24 hours. Try again tomorrow.",
      sent: "Nudge sent.",
    },
    (result) => {
      if (result.projectId) {
        revalidatePath(
          `/admin/relationships/${clientRelationshipId}/projects/${result.projectId}/milestones/${milestoneId}`,
        );
      }
    },
  );
}
