"use server";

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

const NOT_AUTHORIZED = "You are not authorized to do that.";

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
      return "Could not send the email, so nothing was sent. Try again.";
  }
}

function revalidateWaits(clientRelationshipId: string): void {
  revalidatePath("/admin");
  revalidatePath(`/admin/relationships/${clientRelationshipId}`);
}

export async function sendPaymentReminderAction(
  clientRelationshipId: string,
  paymentGateId: string,
  _prevState: ReminderState,
  _formData: FormData,
): Promise<ReminderState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", message: NOT_AUTHORIZED };

  let result: ReminderClaimResult;
  try {
    result = await remindPaymentGate(clientRelationshipId, paymentGateId);
  } catch (error: unknown) {
    console.error(
      "Failed to send a payment reminder",
      error instanceof Error ? error.message : String(error),
    );
    return { status: "error", message: "Could not send the email, so nothing was sent. Try again." };
  }

  switch (result.status) {
    case "missing":
      return { status: "error", message: "Payment not found." };
    case "not-waiting":
      return {
        status: "error",
        message: "Only an attached invoice with a Stripe link can be reminded.",
      };
    case "cooling-down":
      return {
        status: "error",
        message: "Already reminded in the last 24 hours. Try again tomorrow.",
      };
    case "not-sent":
      return { status: "error", message: notSentMessage(result.reason) };
    case "sent":
      break;
  }

  revalidateWaits(clientRelationshipId);
  revalidatePath(`/admin/relationships/${clientRelationshipId}/payment-gates`);
  revalidatePath("/admin/payments");
  return { status: "success", message: "Reminder sent." };
}

export async function nudgeMilestoneAction(
  clientRelationshipId: string,
  milestoneId: string,
  _prevState: ReminderState,
  _formData: FormData,
): Promise<ReminderState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", message: NOT_AUTHORIZED };

  let result: ReminderClaimResult;
  try {
    result = await nudgeMilestone(clientRelationshipId, milestoneId);
  } catch (error: unknown) {
    console.error(
      "Failed to send a milestone nudge",
      error instanceof Error ? error.message : String(error),
    );
    return { status: "error", message: "Could not send the email, so nothing was sent. Try again." };
  }

  switch (result.status) {
    case "missing":
      return { status: "error", message: "Milestone not found." };
    case "not-waiting":
      return {
        status: "error",
        message: "Only a milestone waiting on the client's approval can be nudged.",
      };
    case "cooling-down":
      return {
        status: "error",
        message: "Already nudged in the last 24 hours. Try again tomorrow.",
      };
    case "not-sent":
      return { status: "error", message: notSentMessage(result.reason) };
    case "sent":
      break;
  }

  revalidateWaits(clientRelationshipId);
  if (result.projectId) {
    revalidatePath(
      `/admin/relationships/${clientRelationshipId}/projects/${result.projectId}/milestones/${milestoneId}`,
    );
  }
  return { status: "success", message: "Nudge sent." };
}
