import { STEP_SOURCE_SELECT } from "@/lib/admin/steps";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { ClientRelationshipLifecycle } from "@/lib/generated/prisma/enums";

/**
 * Lists client relationships for the admin index (A02), newest activity
 * first, with the inputs the shared next-step rules need
 * (`lib/admin/steps.ts`). The name and lifecycle filters run in the database;
 * archived relationships only show when that lifecycle is picked. "Needs
 * action only" and paging happen in the page, after the step rules have run.
 */
export async function listClientRelationships(
  filters: { q?: string; lifecycle?: ClientRelationshipLifecycle | null } = {},
) {
  return prisma.clientRelationship.findMany({
    where: {
      lifecycle: filters.lifecycle ?? { not: "ARCHIVED" },
      ...(filters.q
        ? ({
            name: { contains: filters.q, mode: "insensitive" },
          } satisfies Prisma.ClientRelationshipWhereInput)
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    select: { ...STEP_SOURCE_SELECT, updatedAt: true },
  });
}

/** How many relationships exist, and how many of them are not archived. */
export async function countClientRelationships(): Promise<{
  total: number;
  unarchived: number;
}> {
  const rows = await prisma.clientRelationship.groupBy({
    by: ["lifecycle"],
    _count: { _all: true },
  });
  let total = 0;
  let unarchived = 0;
  for (const row of rows) {
    total += row._count._all;
    if (row.lifecycle !== "ARCHIVED") unarchived += row._count._all;
  }
  return { total, unarchived };
}

/** The fields the relationship edit form shows. Null when the id does not exist. */
export async function getRelationshipForEdit(id: string) {
  return prisma.clientRelationship.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      legalName: true,
      primaryContactName: true,
      primaryContactEmail: true,
      primaryContactPhone: true,
      summary: true,
      lifecycle: true,
    },
  });
}
