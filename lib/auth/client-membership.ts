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
  return (await claimInvitedMemberships(clerkUserId))
    ? findActiveMembership(clerkUserId)
    : null;
}

/**
 * Links INVITED client users (Unit 17, owner decision) to the Clerk user
 * whose VERIFIED email they were invited at. Cheap when nothing is pending:
 * Clerk is only asked for the user's emails when an invitation exists.
 * Returns how many invitations were claimed.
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
      error instanceof Error ? error.message : String(error),
    );
    return 0;
  }
  if (emails.length === 0) return 0;

  const invites = await prisma.clientUser.findMany({
    where: { status: "INVITED", email: { in: emails } },
    select: { id: true, clientRelationshipId: true },
  });

  let claimed = 0;
  for (const invite of invites) {
    // The person may already have a (removed) row in that relationship from
    // before: reactivate it and retire the invite instead of duplicating.
    const prior = await prisma.clientUser.findFirst({
      where: { clientRelationshipId: invite.clientRelationshipId, clerkUserId },
      select: { id: true },
    });
    if (prior) {
      await prisma.$transaction([
        prisma.clientUser.update({ where: { id: prior.id }, data: { status: "ACTIVE" } }),
        prisma.clientUser.update({ where: { id: invite.id }, data: { status: "REMOVED" } }),
      ]);
    } else {
      await prisma.clientUser.updateMany({
        where: { id: invite.id, status: "INVITED" },
        data: { clerkUserId, status: "ACTIVE" },
      });
    }
    claimed += 1;
  }
  return claimed;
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
