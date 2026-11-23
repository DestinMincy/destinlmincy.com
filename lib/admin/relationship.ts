import { STEP_SOURCE_SELECT } from "@/lib/admin/steps";
import { prisma } from "@/lib/db/client";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";

/**
 * Read-only data for the relationship overview (A04): the step inputs, the
 * projects table, portal access, and an activity feed built only from
 * timestamps the schema already stores (no event log exists for these).
 */
export async function getRelationshipOverview(id: string) {
  const relationship = await prisma.clientRelationship.findUnique({
    where: { id },
    select: {
      ...STEP_SOURCE_SELECT,
      legalName: true,
      primaryContactEmail: true,
      primaryContactPhone: true,
      summary: true,
      createdAt: true,
      users: {
        where: { status: { in: ["ACTIVE", "INVITED"] } },
        orderBy: { createdAt: "asc" },
        select: { id: true, email: true, name: true, status: true },
      },
      projects: {
        where: { status: { not: "ARCHIVED" } },
        orderBy: [{ createdAt: "desc" }],
        select: {
          id: true,
          name: true,
          status: true,
          targetDate: true,
          milestones: { select: { status: true } },
        },
      },
    },
  });
  if (!relationship) return null;

  const [approvals, readyMilestones, gates, contracts] = await Promise.all([
    prisma.milestoneApproval.findMany({
      where: { clientRelationshipId: id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        action: true,
        actorName: true,
        createdAt: true,
        milestone: { select: { title: true } },
      },
    }),
    prisma.milestone.findMany({
      where: { clientRelationshipId: id, status: "READY_FOR_REVIEW" },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: { id: true, title: true, updatedAt: true, readyForReviewAt: true },
    }),
    prisma.paymentGate.findMany({
      where: { clientRelationshipId: id, status: { in: ["ATTACHED", "PAID"] } },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: {
        id: true,
        label: true,
        status: true,
        amount: true,
        currency: true,
        updatedAt: true,
        firstRequestedAt: true,
        paidAt: true,
      },
    }),
    prisma.contract.findMany({
      where: {
        clientRelationshipId: id,
        status: { in: ["SENT_FOR_SIGNING", "CLIENT_SIGNED", "COMPLETE"] },
      },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: {
        id: true,
        title: true,
        status: true,
        updatedAt: true,
        sentAt: true,
        clientSignedAt: true,
        completedAt: true,
        templateVersion: { select: { versionNumber: true } },
      },
    }),
  ]);

  const activity: { key: string; at: Date; text: string }[] = [];
  for (const a of approvals) {
    const who = a.actorName ?? "The client";
    activity.push({
      key: `a-${a.id}`,
      at: a.createdAt,
      text:
        a.action === "APPROVED"
          ? `${who} approved “${a.milestone.title}”.`
          : `${who} requested changes on “${a.milestone.title}”.`,
    });
  }
  for (const m of readyMilestones) {
    activity.push({ key: `m-${m.id}`, at: m.readyForReviewAt ?? m.updatedAt, text: `You marked “${m.title}” ready for review.` });
  }
  for (const g of gates) {
    const amount = formatPaymentGateAmount(g.amount, g.currency);
    activity.push({
      key: `g-${g.id}`,
      // Unit 17 R6: the stored event time when there is one.
      at:
        g.status === "ATTACHED"
          ? (g.firstRequestedAt ?? g.updatedAt)
          : (g.paidAt ?? g.updatedAt),
      text:
        g.status === "PAID"
          ? `${g.label} paid${amount ? `, ${amount}` : ""}.`
          : `${g.label} attached from Stripe.`,
    });
  }
  for (const c of contracts) {
    const name = c.templateVersion
      ? `${c.title} v${c.templateVersion.versionNumber}`
      : c.title;
    const what =
      c.status === "COMPLETE"
        ? "signed by both parties"
        : c.status === "CLIENT_SIGNED"
          ? "signed by the client"
          : "sent for signature";
    // The stored event time: sent, client signed and completed each have one.
    const at =
      (c.status === "COMPLETE"
        ? c.completedAt
        : c.status === "CLIENT_SIGNED"
          ? c.clientSignedAt
          : c.sentAt) ?? c.updatedAt;
    activity.push({ key: `c-${c.id}`, at, text: `${name} ${what}.` });
  }
  activity.push({ key: "created", at: relationship.createdAt, text: "Relationship created." });
  activity.sort((x, y) => y.at.getTime() - x.at.getTime());

  return { relationship, activity: activity.slice(0, 6) };
}

export type RelationshipOverview = NonNullable<Awaited<ReturnType<typeof getRelationshipOverview>>>;
