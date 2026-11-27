import { errorMessage } from "@/lib/errors";
import { clerkClient } from "@clerk/nextjs/server";

import { prisma } from "@/lib/db/client";

export interface ClientMembership {
  clientUserId: string;
  clientRelationshipId: string;
  clientRelationshipName: string;
}

/**
 * Looks up the client relationship a Clerk user is attached to, if any.
 * A Clerk user with no matching, active `ClientUser` row has no portal
 * access: a removed/deactivated membership (`status: "REMOVED"`) is
 * excluded here, which is what actually revokes portal access when an
 * admin deactivates a client user.
 *
 * The domain model intentionally allows one Clerk user to belong to
 * multiple client relationships (no unique constraint on `clerkUserId`).
 * Portal v1 surfaces a single relationship, so this helper returns the
 * oldest active membership deterministically; multi-relationship
 * selection UX belongs to the client portal unit.
 */
export async function findClientMembershipByClerkUserId(
  clerkUserId: string,
): Promise<ClientMembership | null> {
  const found = await findActiveMembership(clerkUserId);
  if (found) return found;
  // First sign-in after an invitation: link the invited row, then re-read.
  // Re-read even when this call claimed nothing: the portal layout and page
  // render concurrently, so the other one may have just claimed the row, and
  // this call must still see the membership (otherwise the first portal visit
  // after an invitation renders an empty page). The claim itself is one count
  // query when nothing is pending.
  await claimInvitedMemberships(clerkUserId);
  return findActiveMembership(clerkUserId);
}

/**
 * Links INVITED client users (Unit 17, owner decision) to the Clerk user
 * whose VERIFIED email they were invited at. Cheap when nothing is pending:
 * Clerk is only asked for the user's emails when an invitation exists.
 * Returns how many invitations ended as an active membership for this user.
 *
 * An invitation never undoes a removal: a REMOVED row is reactivated only
 * when the invitation was sent after the removal. An older invitation is a
 * leftover and is retired instead.
 */
export async function claimInvitedMemberships(clerkUserId: string): Promise<number> {
  const pending = await prisma.clientUser.count({ where: { status: "INVITED" } });
  if (pending === 0) return 0;

  let emails: string[];
  try {
    const client = await clerkClient();
    const user = await client.users.getUser(clerkUserId);
    emails = user.emailAddresses
      .filter((address) => address.verification?.status === "verified")
      .map((address) => address.emailAddress.toLowerCase());
  } catch (error: unknown) {
    console.error(
      "Failed to read Clerk emails for invitation claim",
      errorMessage(error),
    );
    return 0;
  }
  if (emails.length === 0) return 0;

  const invites = await prisma.clientUser.findMany({
    where: { status: "INVITED", email: { in: emails } },
    select: { id: true, clientRelationshipId: true, invitedAt: true, createdAt: true },
  });

  let claimed = 0;
  for (const invite of invites) {
    // The person may already have a row in that relationship from before.
    const prior = await prisma.clientUser.findFirst({
      where: { clientRelationshipId: invite.clientRelationshipId, clerkUserId },
      select: { id: true, status: true, updatedAt: true },
    });

    if (!prior) {
      try {
        const linked = await prisma.clientUser.updateMany({
          where: { id: invite.id, status: "INVITED" },
          data: { clerkUserId, status: "ACTIVE" },
        });
        claimed += linked.count;
      } catch (error: unknown) {
        if (!isUniqueViolation(error)) throw error;
        // An admin attached this person between the check above and the
        // update. That row is their membership: retire the invite and carry on.
        await retireInvite(invite.id);
        claimed += 1;
      }
      continue;
    }

    if (prior.status === "ACTIVE") {
      await retireInvite(invite.id);
      claimed += 1;
      continue;
    }

    // `updatedAt` on a REMOVED row is when it was removed: nothing edits a
    // removed client user afterwards.
    const sentAt = invite.invitedAt ?? invite.createdAt;
    if (sentAt.getTime() <= prior.updatedAt.getTime()) {
      await retireInvite(invite.id);
      continue;
    }

    // Invited again after the removal: reactivate the old row and retire the
    // invite instead of duplicating the person. Both writes are conditional,
    // so an invite the admin withdrew in the meantime reactivates nothing.
    claimed += await prisma.$transaction(async (tx) => {
      const retired = await tx.clientUser.updateMany({
        where: { id: invite.id, status: "INVITED" },
        data: { status: "REMOVED" },
      });
      if (retired.count === 0) return 0;
      const reactivated = await tx.clientUser.updateMany({
        where: { id: prior.id, status: "REMOVED" },
        data: { status: "ACTIVE" },
      });
      return reactivated.count;
    });
  }
  return claimed;
}

async function retireInvite(inviteId: string): Promise<void> {
  await prisma.clientUser.updateMany({
    where: { id: inviteId, status: "INVITED" },
    data: { status: "REMOVED" },
  });
}

/** Prisma P2002, read by code so this module needs no generated-client import. */
function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "P2002";
}

async function findActiveMembership(
  clerkUserId: string,
): Promise<ClientMembership | null> {
  const clientUser = await prisma.clientUser.findFirst({
    where: { clerkUserId, status: "ACTIVE" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      clientRelationshipId: true,
      clientRelationship: { select: { name: true } },
    },
  });

  if (!clientUser) {
    return null;
  }

  return {
    clientUserId: clientUser.id,
    clientRelationshipId: clientUser.clientRelationshipId,
    clientRelationshipName: clientUser.clientRelationship.name,
  };
}
