"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/current-user";
import type { MilestoneApprovalResult } from "@/lib/milestones/queries";
import { addMilestoneApproval } from "@/lib/milestones/queries";
import { queueNotification } from "@/lib/notifications/dispatch";
import { notifyAdminOfMilestoneDecision } from "@/lib/notifications/events";
import { getPortalMembership } from "@/lib/portal/membership";

/** Longest change-request note accepted; the textarea carries the same limit. */
const MAX_NOTE_LENGTH = 4000;

type ActionResult = { success: boolean; error?: string };

/**
 * Who is acting, from the session alone: the relationship is the signed-in
 * user's own membership, never a value the browser sent.
 */
async function getClientActor(): Promise<
  | { ok: true; clerkUserId: string; clientRelationshipId: string; actorName: string | null }
  | { ok: false; error: string }
> {
  const { userId, membership } = await getPortalMembership();
  if (!userId) {
    return { ok: false, error: "You must be signed in." };
  }
  if (!membership) {
    return { ok: false, error: "You do not have access to this relationship." };
  }

  const user = await getCurrentUser();
  const actorName =
    user
      ? [user.firstName, user.lastName].filter(Boolean).join(" ") || null
      : null;

  return {
    ok: true,
    clerkUserId: userId,
    clientRelationshipId: membership.clientRelationshipId,
    actorName,
  };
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

/**
 * Records the client's decision on a milestone of their own relationship and
 * queues the admin email. Server Action arguments arrive unchecked, so the
 * id's type is verified here.
 */
async function recordDecision(
  milestoneId: unknown,
  decision: { action: "APPROVED" } | { action: "CHANGES_REQUESTED"; note: string },
): Promise<ActionResult> {
  const actor = await getClientActor();
  if (!actor.ok) {
    return { success: false, error: actor.error };
  }
  if (typeof milestoneId !== "string") {
    return { success: false, error: "That milestone is no longer available." };
  }
  const { clientRelationshipId, actorName } = actor;

  let result: MilestoneApprovalResult;
  try {
    result = await addMilestoneApproval({
      milestoneId,
      clientRelationshipId,
      actorClerkUserId: actor.clerkUserId,
      actorName,
      ...decision,
    });
  } catch (error: unknown) {
    console.error("Failed to record milestone decision", error);
    return { success: false, error: "Something went wrong. Try again." };
  }

  if (result.status !== "recorded") {
    // The milestone was not eligible, so nothing was written.
    return { success: false, error: describeApprovalRejection(result) };
  }

  // "Destin will be notified" / "Destin sees this right away" (Unit 17 R9).
  // After the response; never fails this.
  queueNotification(
    decision.action === "APPROVED" ? "milestone approved" : "changes requested",
    () =>
      notifyAdminOfMilestoneDecision(clientRelationshipId, milestoneId, {
        ...decision,
        actorName,
      }),
  );

  revalidatePath(`/portal/projects`);
  return { success: true };
}

/** Approves a milestone on behalf of the signed-in client user. */
export async function approveMilestoneAction(milestoneId: string): Promise<ActionResult> {
  return recordDecision(milestoneId, { action: "APPROVED" });
}

/**
 * Sends a milestone back with the client's note on what should change. The
 * note is required and capped.
 */
export async function requestMilestoneChangesAction(
  milestoneId: string,
  rawNote: string,
): Promise<ActionResult> {
  const note = typeof rawNote === "string" ? rawNote.trim() : "";
  if (!note) {
    return {
      success: false,
      error: "A note explaining the requested changes is required.",
    };
  }
  if (note.length > MAX_NOTE_LENGTH) {
    return { success: false, error: "A note can be 4,000 characters at most." };
  }
  return recordDecision(milestoneId, { action: "CHANGES_REQUESTED", note });
}
