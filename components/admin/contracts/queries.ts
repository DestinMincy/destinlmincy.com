import { prisma } from "@/lib/db/client";

/** The fields RelationshipHeader needs (name, lifecycle pill, Message client). */
export function getRelationshipHead(id: string) {
  return prisma.clientRelationship.findUnique({
    where: { id },
    select: { id: true, name: true, lifecycle: true, primaryContactEmail: true },
  });
}
