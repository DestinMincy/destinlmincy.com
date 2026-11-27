import { prisma } from "@/lib/db/client";

export async function getRelationshipIdentity(clientRelationshipId: string) {
  return prisma.clientRelationship.findUnique({
    where: { id: clientRelationshipId },
    select: { id: true, name: true },
  });
}

export async function listApplicationSites(clientRelationshipId: string) {
  return prisma.applicationSite.findMany({
    where: { clientRelationshipId },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    include: {
      _count: { select: { projects: true } },
    },
  });
}

export async function getApplicationSite(
  clientRelationshipId: string,
  applicationSiteId: string,
) {
  return prisma.applicationSite.findFirst({
    where: { id: applicationSiteId, clientRelationshipId },
  });
}

/**
 * The applications and sites a project form can offer: the active ones, plus
 * the one `currentProjectId` is already attached to, even when archived.
 */
export async function listApplicationSiteOptions(
  clientRelationshipId: string,
  currentProjectId?: string,
) {
  return prisma.applicationSite.findMany({
    where: {
      clientRelationshipId,
      OR: [
        { status: "ACTIVE" },
        ...(currentProjectId
          ? [{ projects: { some: { id: currentProjectId } } }]
          : []),
      ],
    },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    select: { id: true, name: true, status: true },
  });
}

export async function listProjects(clientRelationshipId: string) {
  return prisma.project.findMany({
    where: { clientRelationshipId },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    include: {
      applicationSite: { select: { id: true, name: true, status: true } },
    },
  });
}

export async function getProject(
  clientRelationshipId: string,
  projectId: string,
) {
  return prisma.project.findFirst({
    where: { id: projectId, clientRelationshipId },
    include: {
      applicationSite: {
        select: { id: true, name: true, status: true, type: true },
      },
    },
  });
}
