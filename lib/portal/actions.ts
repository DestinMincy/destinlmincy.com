"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";

import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import type { MilestoneApprovalResult } from "@/lib/milestones/queries";
import { addMilestoneApproval } from "@/lib/milestones/queries";
import { queueNotification } from "@/lib/notifications/dispatch";
import { notifyAdminOfMilestoneDecision } from "@/lib/notifications/events";

async function getAuthenticatedClientMembership(
  clientRelationshipId: string,
): Promise<
  | { ok: true; clerkUserId: string; actorName: string | null }
  | { ok: false; error: string }
> {
  const { userId } = await auth();
  if (!userId) {
    return { ok: false, error: "You must be signed in." };
  }

  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership || membership.clientRelationshipId !== clientRelationshipId) {
    return { ok: false, error: "You do not have access to this relationship." };
  }

  const user = await currentUser();
  const actorName =
    user
      ? [user.firstName, user.lastName].filter(Boolean).join(" ") || null
      : null;

  return { ok: true, clerkUserId: userId, actorName };
}

/**
 * Turns an eligibility rejection from `addMilestoneApproval` into copy the
 * client can act on. Eligibility is decided server-side; this only explains
 * the outcome.
 */
function describeApprovalRejection(
  result: Exclude<MilestoneApprovalResult, { status: "recorded" }>,
): string {
  switch (result.status) {
    case "milestone-missing":
      return "That milestone is no longer available.";
    case "approval-not-required":
      return "This milestone does not need your approval.";
    case "not-reviewable":
      // A repeated or stale submission lands here: the first decision already
      // moved the milestone out of review.
      switch (result.milestoneStatus) {
        case "APPROVED":
          return "This milestone has already been approved.";
        case "IN_PROGRESS":
          return "Changes were already requested. We are working on them.";
        case "COMPLETE":
          return "This milestone is already complete.";
        default:
          return "This milestone is not up for review yet.";
      }
  }
}

export interface MilestoneApprovalState {
  status: "idle" | "error" | "success";
  error?: string;
}

export interface MilestoneChangesRequestState {
  status: "idle" | "error" | "success";
  errors: Partial<Record<"note", string>>;
  formError?: string;
}

/**
 * Approves a milestone on behalf of the authenticated client user.
 * The user must belong to the clientRelationshipId.
 */
export async function approveMilestone(
  milestoneId: string,
  clientRelationshipId: string,
): Promise<MilestoneApprovalState> {
  const auth = await getAuthenticatedClientMembership(clientRelationshipId);
  if (!auth.ok) {
    return { status: "error", error: auth.error };
  }

  let result: MilestoneApprovalResult;
  try {
    result = await addMilestoneApproval({
      milestoneId,
      clientRelationshipId,
      actorClerkUserId: auth.clerkUserId,
      actorName: auth.actorName,
      action: "APPROVED",
    });
  } catch (error: unknown) {
    console.error("Failed to record milestone approval", error);
    return { status: "error", error: "Something went wrong. Try again." };
  }

  if (result.status !== "recorded") {
    // The milestone was not eligible, so nothing was written.
    return { status: "error", error: describeApprovalRejection(result) };
  }

  // "Destin will be notified" (Unit 17 R9). After the response; never fails this.
  queueNotification("milestone approved", () =>
    notifyAdminOfMilestoneDecision(clientRelationshipId, milestoneId, {
      action: "APPROVED",
      actorName: auth.actorName,
    }),
  );

  revalidatePath(`/portal/projects`);
  return { status: "success" };
}

/**
 * Records a changes-requested action on a milestone on behalf of the
 * authenticated client user. Requires a note explaining what changes
 * are needed.
 */
export async function requestMilestoneChanges(
  milestoneId: string,
  clientRelationshipId: string,
  _prevState: MilestoneChangesRequestState,
  formData: FormData,
): Promise<MilestoneChangesRequestState> {
  const membership = await getAuthenticatedClientMembership(clientRelationshipId);
  if (!membership.ok) {
    return { status: "error", errors: {}, formError: membership.error };
  }

  const rawNote = formData.get("note");
  const note = typeof rawNote === "string" ? rawNote.trim() : "";

  if (!note) {
    return {
      status: "error",
      errors: { note: "A note explaining the requested changes is required." },
    };
  }

  let result: MilestoneApprovalResult;
  try {
    result = await addMilestoneApproval({
      milestoneId,
      clientRelationshipId,
      actorClerkUserId: membership.clerkUserId,
      actorName: membership.actorName,
      action: "CHANGES_REQUESTED",
      note,
    });
  } catch (error: unknown) {
    console.error("Failed to record milestone changes request", error);
    return {
      status: "error",
      errors: {},
      formError: "Something went wrong. Try again.",
    };
  }

  if (result.status !== "recorded") {
    return {
      status: "error",
      errors: {},
      formError: describeApprovalRejection(result),
    };
  }

  // "Destin sees this right away" (Unit 17 R9), with the client's note.
  queueNotification("changes requested", () =>
    notifyAdminOfMilestoneDecision(clientRelationshipId, milestoneId, {
      action: "CHANGES_REQUESTED",
      actorName: membership.actorName,
      note,
    }),
  );

  revalidatePath(`/portal/projects`);
  return { status: "success", errors: {} };
}

// ── Portal component action adapters ─────────────────────────────────────────
// These wrappers expose the simple { success, error? } shape that
// ApprovalForm.tsx calls from the client.

export async function approveMilestoneAction(
  milestoneId: string,
  clientRelationshipId: string,
): Promise<{ success: boolean; error?: string }> {
  const result = await approveMilestone(milestoneId, clientRelationshipId);
  if (result.status === "success") return { success: true };
  return { success: false, error: result.error };
}

export async function requestMilestoneChangesAction(
  milestoneId: string,
  clientRelationshipId: string,
  notes: string,
): Promise<{ success: boolean; error?: string }> {
  const formData = new FormData();
  formData.set("note", notes);
  const result = await requestMilestoneChanges(
    milestoneId,
    clientRelationshipId,
    { status: "idle", errors: {} },
    formData,
  );
  if (result.status === "success") return { success: true };
  return {
    success: false,
    error: result.formError ?? result.errors.note ?? "Something went wrong.",
  };
}
