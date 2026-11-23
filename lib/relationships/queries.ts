import { STEP_SOURCE_SELECT } from "@/lib/admin/steps";
import { prisma } from "@/lib/db/client";

/**
 * Lists all client relationships for the admin index (A02), newest activity
 * first, with the inputs the shared next-step rules need
 * (`lib/admin/steps.ts`). Filtering and paging happen in the page.
 */
export async function listClientRelationships() {
  return prisma.clientRelationship.findMany({
    orderBy: { updatedAt: "desc" },
    select: {
      ...STEP_SOURCE_SELECT,
      legalName: true,
      primaryContactEmail: true,
      updatedAt: true,
    },
  });
}

/**
 * Loads one client relationship with its client users (active first)
 * for the admin detail view. Returns null when the id does not exist.
 */
export async function getClientRelationshipWithUsers(id: string) {
  return prisma.clientRelationship.findUnique({
    where: { id },
    include: {
      users: {
        // ACTIVE is defined before REMOVED in ClientUserStatus, so
        // `asc` sorting keeps active memberships first on the detail page.
        orderBy: [{ status: "asc" }, { createdAt: "asc" }],
      },
    },
  });
}

export type ClientRelationshipListItem = Awaited<
  ReturnType<typeof listClientRelationships>
>[number];

export type ClientRelationshipDetail = NonNullable<
  Awaited<ReturnType<typeof getClientRelationshipWithUsers>>
>;
