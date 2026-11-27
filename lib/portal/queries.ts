import { CLIENT_VISIBLE_CONTRACT_STATUSES } from "@/lib/contracts/visibility";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { SubscriptionInterval } from "@/lib/generated/prisma/enums";

// ------------------------------------------------------------------
// Contracts
// ------------------------------------------------------------------

export interface PortalContract {
  id: string;
  /** The contract's own title (`Contract.title`). */
  title: string;
  status: string;
  createdAt: Date;
  /** Whether a generated PDF is stored, so the portal can offer a download. */
  hasGeneratedPdf: boolean;
  /** Whether the archived signed PDF is stored. */
  hasSignedPdf: boolean;
}

export async function listPortalContracts(
  clientRelationshipId: string,
): Promise<PortalContract[]> {
  const rows = await prisma.contract.findMany({
    // Unsent contracts are never shown to a client.
    where: {
      clientRelationshipId,
      status: { in: [...CLIENT_VISIBLE_CONTRACT_STATUSES] },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      createdAt: true,
      s3Key: true,
      signedS3Key: true,
    },
  });
  // Only whether a document exists is exposed, never the S3 key itself: the
  // download route resolves the key server-side.
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    createdAt: r.createdAt,
    hasGeneratedPdf: r.s3Key !== null,
    hasSignedPdf: r.signedS3Key !== null,
  }));
}

// ------------------------------------------------------------------
// Payment Gates
// ------------------------------------------------------------------

export interface PortalPaymentGate {
  id: string;
  label: string;
  status: string;
  paymentType: string;
  amount: string | null;
  currency: string;
  dueDate: Date | null;
  requiredBeforeWork: boolean;
  /** Stripe invoice or payment link URL. Only present while payment is open. */
  payUrl: string | null;
  projectName: string | null;
  createdAt: Date;
}

export async function listPortalPaymentGates(
  clientRelationshipId: string,
): Promise<PortalPaymentGate[]> {
  const rows = await prisma.paymentGate.findMany({
    where: { clientRelationshipId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      label: true,
      status: true,
      paymentType: true,
      amount: true,
      currency: true,
      dueDate: true,
      requiredBeforeWork: true,
      stripeUrl: true,
      createdAt: true,
      project: { select: { name: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    status: r.status,
    paymentType: r.paymentType,
    amount: r.amount === null ? null : r.amount.toString(),
    currency: r.currency,
    dueDate: r.dueDate,
    requiredBeforeWork: r.requiredBeforeWork,
    // A paid or waived gate keeps its URL in the admin record, but the client
    // should not be handed a link to pay something already settled.
    payUrl:
      r.status === "PAID" || r.status === "WAIVED" ? null : r.stripeUrl,
    projectName: r.project?.name ?? null,
    createdAt: r.createdAt,
  }));
}

// ------------------------------------------------------------------
// Subscriptions
// ------------------------------------------------------------------

export interface PortalSubscription {
  id: string;
  serviceType: string;
  status: string;
  currentPeriodEndsAt: Date | null;
  /** Unit 18 Stripe billing; amount null on a legacy record. */
  description: string | null;
  amountCents: number | null;
  currency: string;
  billingInterval: SubscriptionInterval | null;
  cancelAtPeriodEnd: boolean;
  /** Server-side only: decides whether cancelling goes through Stripe. */
  stripeSubscriptionId: string | null;
}

const PORTAL_SUBSCRIPTION_SELECT = {
  id: true,
  serviceType: true,
  status: true,
  currentPeriodEndsAt: true,
  description: true,
  amountCents: true,
  currency: true,
  billingInterval: true,
  cancelAtPeriodEnd: true,
  stripeSubscriptionId: true,
} as const;

export async function listPortalSubscriptions(
  clientRelationshipId: string,
): Promise<PortalSubscription[]> {
  const rows = await prisma.subscriptionReference.findMany({
    where: { clientRelationshipId },
    orderBy: { createdAt: "asc" },
    select: PORTAL_SUBSCRIPTION_SELECT,
  });
  return rows;
}

// ------------------------------------------------------------------
// Projects (client-visible, not archived)
// ------------------------------------------------------------------

export interface PortalProject {
  id: string;
  name: string;
  status: string;
  targetDate: Date | null;
  clientFacingDescription: string | null;
}

export async function listPortalProjects(
  clientRelationshipId: string,
): Promise<PortalProject[]> {
  const rows = await prisma.project.findMany({
    where: {
      clientRelationshipId,
      status: { not: "ARCHIVED" },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      status: true,
      targetDate: true,
      clientFacingDescription: true,
    },
  });
  return rows;
}

// ------------------------------------------------------------------
// Single project with milestones + deliverables
// ------------------------------------------------------------------

export interface PortalApproval {
  id: string;
  actorName: string | null;
  action: string;
  note: string | null;
  createdAt: Date;
}

export interface PortalMilestone {
  id: string;
  /** The milestone's stored number in its project ("Milestone 3"). */
  number: number;
  title: string;
  status: string;
  targetDate: Date | null;
  approvalRequired: boolean;
  clientFacingUpdate: string | null;
  /** Last change to the milestone (stands in for "ready since"). */
  updatedAt: Date;
  approvals: PortalApproval[];
  deliverables: PortalDeliverable[];
}

export interface PortalDeliverable {
  id: string;
  label: string;
  url: string | null;
  /** DeliverableType: LINK, DOCUMENT, VIDEO or OTHER. */
  type: string;
  createdAt: Date;
}

export interface PortalProjectDetail extends PortalProject {
  startDate: Date | null;
  /** ApplicationSiteType of the linked application or site, if any. */
  siteType: string | null;
  milestones: PortalMilestone[];
  deliverables: PortalDeliverable[];
}

const PORTAL_DELIVERABLE_SELECT = {
  id: true,
  label: true,
  url: true,
  type: true,
  createdAt: true,
} as const satisfies Prisma.DeliverableSelect;

/**
 * One client-visible project. An archived project is not client-visible, so
 * it reads as missing here (the page 404s) exactly as it is left off the
 * portal project list.
 */
export async function getPortalProjectDetail(
  projectId: string,
  clientRelationshipId: string,
): Promise<PortalProjectDetail | null> {
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      clientRelationshipId,
      status: { not: "ARCHIVED" },
    },
    select: {
      id: true,
      name: true,
      status: true,
      targetDate: true,
      startDate: true,
      clientFacingDescription: true,
      applicationSite: { select: { type: true } },
      milestones: {
        orderBy: { number: "asc" },
        select: {
          id: true,
          number: true,
          title: true,
          status: true,
          targetDate: true,
          approvalRequired: true,
          clientFacingUpdate: true,
          updatedAt: true,
          approvals: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              actorName: true,
              action: true,
              note: true,
              createdAt: true,
            },
          },
          deliverables: {
            where: { visibility: "CLIENT" },
            select: PORTAL_DELIVERABLE_SELECT,
          },
        },
      },
      deliverables: {
        where: { visibility: "CLIENT" },
        select: PORTAL_DELIVERABLE_SELECT,
      },
    },
  });

  if (!project) return null;

  const { applicationSite, ...rest } = project;
  return {
    ...rest,
    siteType: applicationSite?.type ?? null,
  };
}

// ------------------------------------------------------------------
// Unit 17 R3 (P01 to P05): project summaries and the overview feed
// ------------------------------------------------------------------

export interface PortalSummaryMilestone {
  id: string;
  /** The milestone's stored number in its project ("milestone 3"). */
  number: number;
  title: string;
  status: string;
  approvalRequired: boolean;
  targetDate: Date | null;
  /** Last change to the milestone ("ready since" when readyForReviewAt is unset). */
  updatedAt: Date;
  /** When the milestone last entered READY_FOR_REVIEW (Unit 17 R6). */
  readyForReviewAt: Date | null;
  /** When the latest APPROVED decision was recorded, if any. */
  approvedAt: Date | null;
}

export interface PortalProjectSummary {
  id: string;
  name: string;
  status: string;
  targetDate: Date | null;
  /** ApplicationSiteType of the linked application or site, if any. */
  siteType: string | null;
  milestones: PortalSummaryMilestone[];
}

/** Client-visible (not archived) projects with their milestones in order. */
export async function listPortalProjectSummaries(
  clientRelationshipId: string,
): Promise<PortalProjectSummary[]> {
  const rows = await prisma.project.findMany({
    where: { clientRelationshipId, status: { not: "ARCHIVED" } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      status: true,
      targetDate: true,
      applicationSite: { select: { type: true } },
      milestones: {
        orderBy: { number: "asc" },
        select: {
          id: true,
          number: true,
          title: true,
          status: true,
          approvalRequired: true,
          targetDate: true,
          updatedAt: true,
          readyForReviewAt: true,
          approvals: {
            where: { action: "APPROVED" },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
        },
      },
    },
  });
  return rows.map(({ applicationSite, milestones, ...rest }) => ({
    ...rest,
    siteType: applicationSite?.type ?? null,
    milestones: milestones.map(({ approvals, ...m }) => ({
      ...m,
      approvedAt: approvals[0]?.createdAt ?? null,
    })),
  }));
}

export interface PortalOverviewGate {
  id: string;
  label: string;
  status: string;
  amount: string | null;
  currency: string;
  dueDate: Date | null;
  createdAt: Date;
  /** When the gate was marked paid. Null unless the gate is PAID. */
  paidAt: Date | null;
  /** Stripe link to pay. Only while the gate is ATTACHED. */
  payUrl: string | null;
}

export interface PortalOverviewApproval {
  id: string;
  milestoneTitle: string;
  actorClerkUserId: string;
  actorName: string | null;
  createdAt: Date;
}

export interface PortalOverviewContract {
  id: string;
  /** The contract's own title (`Contract.title`). */
  title: string;
  /** When both parties had signed, from DocuSign. */
  completedAt: Date;
}

export interface PortalOverview {
  projects: PortalProjectSummary[];
  gates: PortalOverviewGate[];
  /** Recent APPROVED milestone decisions, newest first. */
  approvals: PortalOverviewApproval[];
  /** COMPLETE contracts, newest first. */
  completedContracts: PortalOverviewContract[];
}

/** Everything the portal overview (P01) reads, scoped to one relationship. */
export async function getPortalOverview(
  clientRelationshipId: string,
): Promise<PortalOverview> {
  const [projects, gates, approvals, contracts] = await Promise.all([
    listPortalProjectSummaries(clientRelationshipId),
    prisma.paymentGate.findMany({
      where: { clientRelationshipId },
      // Payment schedule order: by due date, undated gates last.
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      select: {
        id: true,
        label: true,
        status: true,
        amount: true,
        currency: true,
        dueDate: true,
        createdAt: true,
        paidAt: true,
        stripeUrl: true,
      },
    }),
    prisma.milestoneApproval.findMany({
      // An archived project is hidden from the portal, and so is its activity.
      where: {
        clientRelationshipId,
        action: "APPROVED",
        milestone: { project: { status: { not: "ARCHIVED" } } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        actorClerkUserId: true,
        actorName: true,
        createdAt: true,
        milestone: { select: { title: true } },
      },
    }),
    prisma.contract.findMany({
      where: { clientRelationshipId, status: "COMPLETE" },
      orderBy: [{ completedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      take: 10,
      select: { id: true, title: true, completedAt: true, updatedAt: true },
    }),
  ]);

  return {
    projects,
    gates: gates.map(({ stripeUrl, amount, ...g }) => ({
      ...g,
      amount: amount === null ? null : amount.toString(),
      payUrl: g.status === "ATTACHED" ? stripeUrl : null,
    })),
    approvals: approvals.map(({ milestone, ...a }) => ({
      ...a,
      milestoneTitle: milestone.title,
    })),
    completedContracts: contracts.map((c) => ({
      id: c.id,
      title: c.title,
      // Only archival writes COMPLETE, and it stamps completedAt with it. The
      // fallback covers a row completed some other way.
      completedAt: c.completedAt ?? c.updatedAt,
    })),
  };
}

// ------------------------------------------------------------------
// Overview action items (pending items the client should act on)
// ------------------------------------------------------------------

export interface PortalActionItems {
  pendingPayments: number;
}

/**
 * Invoices the client can pay right now: a gate with a Stripe link attached
 * and not yet paid or waived. Drives the gold count on the Payments tab.
 */
export async function countPortalPaymentsDue(
  clientRelationshipId: string,
): Promise<number> {
  return prisma.paymentGate.count({
    where: { clientRelationshipId, status: "ATTACHED" },
  });
}

export async function getPortalActionItems(
  clientRelationshipId: string,
): Promise<PortalActionItems> {
  const pendingPayments = await prisma.paymentGate.count({
    where: { clientRelationshipId, status: "PENDING" },
  });
  return { pendingPayments };
}

// ------------------------------------------------------------------
// Unit 17 R3 (P06 to P08): page rows for contracts, payments, subscriptions
// ------------------------------------------------------------------

export interface PortalContractRow {
  id: string;
  /** The contract's own title (`Contract.title`). */
  title: string;
  /** The template version the contract was generated from, when known. */
  versionNumber: number | null;
  status: string;
  createdAt: Date;
  /**
   * The date for the "Signed" column (P06), from DocuSign: when both parties
   * had signed a COMPLETE contract, or when the client signed one that still
   * waits on the countersignature. Null until the client has signed.
   */
  signedAt: Date | null;
  hasGeneratedPdf: boolean;
  hasSignedPdf: boolean;
}

export async function listPortalContractRows(
  clientRelationshipId: string,
): Promise<PortalContractRow[]> {
  const rows = await prisma.contract.findMany({
    // Unsent contracts are never shown to a client.
    where: {
      clientRelationshipId,
      status: { in: [...CLIENT_VISIBLE_CONTRACT_STATUSES] },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      clientSignedAt: true,
      completedAt: true,
      s3Key: true,
      signedS3Key: true,
      templateVersion: { select: { versionNumber: true } },
    },
  });
  // As in listPortalContracts: only whether a document exists is exposed.
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    versionNumber: r.templateVersion?.versionNumber ?? null,
    status: r.status,
    createdAt: r.createdAt,
    signedAt:
      r.status === "COMPLETE"
        ? (r.completedAt ?? r.updatedAt)
        : r.status === "CLIENT_SIGNED"
          ? (r.clientSignedAt ?? r.updatedAt)
          : null,
    hasGeneratedPdf: r.s3Key !== null,
    hasSignedPdf: r.signedS3Key !== null,
  }));
}

export interface PortalPaymentRow {
  id: string;
  label: string;
  status: string;
  amount: string | null;
  currency: string;
  dueDate: Date | null;
  /** When the gate was marked paid. Null unless the gate is PAID. */
  paidAt: Date | null;
  projectName: string | null;
  /** Stripe link to pay. Only while the gate is ATTACHED. */
  payUrl: string | null;
  /** Stripe hosted invoice (carries the receipt). Only once the gate is PAID. */
  receiptUrl: string | null;
  /** Title of an APPROVED milestone whose payment dependency is this gate. */
  releasedByMilestone: string | null;
}

export async function listPortalPaymentRows(
  clientRelationshipId: string,
): Promise<PortalPaymentRow[]> {
  const [rows, approved] = await Promise.all([
    prisma.paymentGate.findMany({
      where: { clientRelationshipId },
      // Schedule order: dated gates first by due date, then undated ones.
      orderBy: [
        { dueDate: { sort: "asc", nulls: "last" } },
        { createdAt: "asc" },
      ],
      select: {
        id: true,
        label: true,
        status: true,
        amount: true,
        currency: true,
        dueDate: true,
        paidAt: true,
        stripeUrl: true,
        project: { select: { name: true } },
      },
    }),
    prisma.milestone.findMany({
      where: {
        clientRelationshipId,
        status: "APPROVED",
        paymentDependencyId: { not: null },
      },
      orderBy: { updatedAt: "asc" },
      select: { title: true, paymentDependencyId: true },
    }),
  ]);
  const releasedBy = new Map<string, string>();
  for (const m of approved) {
    if (m.paymentDependencyId) releasedBy.set(m.paymentDependencyId, m.title);
  }
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    status: r.status,
    amount: r.amount === null ? null : r.amount.toString(),
    currency: r.currency,
    dueDate: r.dueDate,
    paidAt: r.paidAt,
    projectName: r.project?.name ?? null,
    payUrl: r.status === "ATTACHED" ? r.stripeUrl : null,
    receiptUrl: r.status === "PAID" ? r.stripeUrl : null,
    releasedByMilestone: releasedBy.get(r.id) ?? null,
  }));
}

export interface PortalSubscriptionRow extends PortalSubscription {
  /** What the service covers: the application/site name, else the project. */
  coversName: string | null;
}

export async function listPortalSubscriptionRows(
  clientRelationshipId: string,
): Promise<PortalSubscriptionRow[]> {
  const rows = await prisma.subscriptionReference.findMany({
    where: { clientRelationshipId },
    orderBy: { createdAt: "asc" },
    select: {
      ...PORTAL_SUBSCRIPTION_SELECT,
      applicationSite: { select: { name: true } },
      project: { select: { name: true } },
    },
  });
  return rows.map(({ applicationSite, project, ...rest }) => ({
    ...rest,
    coversName: applicationSite?.name ?? project?.name ?? null,
  }));
}
