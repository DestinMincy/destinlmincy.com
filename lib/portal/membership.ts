import { auth } from "@clerk/nextjs/server";
import { cache } from "react";

import {
  findClientMembershipByClerkUserId,
  type ClientMembership,
} from "@/lib/auth/client-membership";

/**
 * The signed-in Clerk user and their portal membership, looked up once per
 * request however many of the layout, the page and an action ask for it.
 * `userId` is null when signed out; `membership` is null when the user is not
 * an active client user of any relationship.
 */
export const getPortalMembership = cache(
  async (): Promise<{ userId: string | null; membership: ClientMembership | null }> => {
    const { userId } = await auth();
    return {
      userId,
      membership: userId ? await findClientMembershipByClerkUserId(userId) : null,
    };
  },
);
