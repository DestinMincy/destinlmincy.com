import { prisma } from "@/lib/db/client";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";

/** Longest query the admin search accepts; longer input is cut. */
export const SEARCH_MAX_LENGTH = 100;
const LIMIT = 20;

/**
 * Read-only admin search (`/admin/search?q=`): relationships by name, legal
 * name or contact email; contracts by template name or signer email; payment
 * gates by label or Stripe id. Case-insensitive substring match.
 */
export async function searchAdmin(rawQuery: string) {
  const q = rawQuery.trim().slice(0, SEARCH_MAX_LENGTH);
  if (!q) return null;
  const has = { contains: q, mode: "insensitive" as const };

  const [relationships, contracts, gates] = await Promise.all([
    prisma.clientRelationship.findMany({
      where: { OR: [{ name: has }, { legalName: has }, { primaryContactEmail: has }] },
      orderBy: { updatedAt: "desc" },
      take: LIMIT,
      select: { id: true, name: true, legalName: true, lifecycle: true, primaryContactEmail: true },
    }),
    prisma.contract.findMany({
      where: {
        OR: [
          { signerEmail: has },
          { templateVersion: { contractTemplate: { name: has } } },
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: LIMIT,
      select: {
        id: true,
        status: true,
        signerEmail: true,
        clientRelationshipId: true,
        clientRelationship: { select: { name: true } },
        templateVersion: {
          select: { versionNumber: true, contractTemplate: { select: { name: true } } },
        },
      },
    }),
    prisma.paymentGate.findMany({
      where: { OR: [{ label: has }, { stripeId: has }] },
      orderBy: { updatedAt: "desc" },
      take: LIMIT,
      select: {
        id: true,
        label: true,
        status: true,
        amount: true,
        currency: true,
        stripeId: true,
        clientRelationshipId: true,
        clientRelationship: { select: { name: true } },
      },
    }),
  ]);

  return {
    query: q,
    relationships,
    contracts: contracts.map((c) => ({
      id: c.id,
      status: c.status,
      signerEmail: c.signerEmail,
      relationshipId: c.clientRelationshipId,
      relationshipName: c.clientRelationship.name,
      template: c.templateVersion
        ? `${c.templateVersion.contractTemplate.name} v${c.templateVersion.versionNumber}`
        : null,
    })),
    gates: gates.map((g) => ({
      id: g.id,
      label: g.label,
      status: g.status,
      amount: formatPaymentGateAmount(g.amount, g.currency),
      stripeId: g.stripeId,
      relationshipId: g.clientRelationshipId,
      relationshipName: g.clientRelationship.name,
    })),
  };
}

/** Relationships for the "New project" picker (archived ones left out). */
export async function listRelationshipOptions() {
  return prisma.clientRelationship.findMany({
    where: { lifecycle: { not: "ARCHIVED" } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
