import { prisma } from "@/lib/db/client";

/**
 * Read-only lookups the Unit 17 work pages (A06 to A14) need on top of
 * lib/client-work and lib/milestones. No writes live here.
 */

/** Relationship fields the shared RelationshipHeader and breadcrumbs use. */
export async function getRelationshipHeader(clientRelationshipId: string) {
  return prisma.clientRelationship.findUnique({
    where: { id: clientRelationshipId },
    select: {
      id: true,
      name: true,
      lifecycle: true,
      primaryContactName: true,
      primaryContactEmail: true,
    },
  });
}

export type RelationshipHeaderData = NonNullable<
  Awaited<ReturnType<typeof getRelationshipHeader>>
>;

/** Milestones per project: total and approved-or-complete (A08). */
export async function getMilestoneProgressByProject(
  clientRelationshipId: string,
): Promise<Map<string, { done: number; total: number }>> {
  const rows = await prisma.milestone.groupBy({
    by: ["projectId", "status"],
    where: { clientRelationshipId },
    _count: { _all: true },
  });
  const progress = new Map<string, { done: number; total: number }>();
  for (const row of rows) {
    const entry = progress.get(row.projectId) ?? { done: 0, total: 0 };
    entry.total += row._count._all;
    if (row.status === "APPROVED" || row.status === "COMPLETE") {
      entry.done += row._count._all;
    }
    progress.set(row.projectId, entry);
  }
  return progress;
}

/** The site or app type for the A10 sub-line ("Web application: ..."). */
export async function getApplicationSiteType(
  clientRelationshipId: string,
  applicationSiteId: string | null,
) {
  if (!applicationSiteId) return null;
  const site = await prisma.applicationSite.findFirst({
    where: { id: applicationSiteId, clientRelationshipId },
    select: { type: true },
  });
  return site?.type ?? null;
}
