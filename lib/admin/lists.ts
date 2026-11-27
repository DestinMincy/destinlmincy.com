import { DAY_MS } from "@/lib/admin/steps";
import { businessMonthStart, businessToday } from "@/lib/dates/calendar";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type {
  ContractStatus,
  MilestoneStatus,
  PaymentGateStatus,
  ProjectStatus,
  SubscriptionReferenceStatus,
  SubscriptionInterval,
} from "@/lib/generated/prisma/enums";
import { formatPaymentGateAmount, isPaymentGateOverdue } from "@/lib/payment-gates/types";

/**
 * Cross-client lists (Unit 17 R7, boards A24 to A27): read-only views over the
 * existing tables, one per type, across every relationship. No writes here.
 * Rows come back in "what needs attention first" order; status wording comes
 * from the same helpers the relationship-scoped pages use.
 */

function byDateAsc(a: Date | null, b: Date | null): number {
  if (a && b) return a.getTime() - b.getTime();
  if (a) return -1;
  if (b) return 1;
  return 0;
}

// ── A24 Projects ────────────────────────────────────────────────────────

const PROJECT_RANK: Record<ProjectStatus, number> = {
  IN_PROGRESS: 0,
  PAUSED: 1,
  PLANNED: 2,
  COMPLETED: 3,
  ARCHIVED: 4,
};

export interface ProjectListRow {
  id: string;
  name: string;
  status: ProjectStatus;
  targetDate: Date | null;
  relationship: { id: string; name: string };
  /** The first milestone not yet approved or complete, if any. */
  nextMilestone: { id: string; title: string; status: MilestoneStatus } | null;
  /**
   * Who moves the next milestone: the client while it waits on their review
   * (the same rule as Today), otherwise you. Null when nothing is open.
   */
  on: "you" | "client" | null;
}

export async function listAllProjects(): Promise<ProjectListRow[]> {
  const projects = await prisma.project.findMany({
    select: {
      id: true,
      name: true,
      status: true,
      targetDate: true,
      clientRelationship: { select: { id: true, name: true } },
      milestones: {
        where: { status: { notIn: ["APPROVED", "COMPLETE"] } },
        orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }],
        take: 1,
        select: { id: true, title: true, status: true, approvalRequired: true },
      },
    },
  });

  return projects
    .map((p) => {
      const next = p.milestones[0] ?? null;
      const on: ProjectListRow["on"] = next
        ? next.status === "READY_FOR_REVIEW" && next.approvalRequired
          ? "client"
          : "you"
        : null;
      return {
        id: p.id,
        name: p.name,
        status: p.status,
        targetDate: p.targetDate,
        relationship: p.clientRelationship,
        nextMilestone: next ? { id: next.id, title: next.title, status: next.status } : null,
        on,
      };
    })
    .sort(
      (a, b) =>
        PROJECT_RANK[a.status] - PROJECT_RANK[b.status] ||
        byDateAsc(a.targetDate, b.targetDate) ||
        a.name.localeCompare(b.name),
    );
}

// ── A25 Contracts ───────────────────────────────────────────────────────

const CONTRACT_RANK: Record<ContractStatus, number> = {
  SENT_FOR_SIGNING: 0,
  CLIENT_SIGNED: 1,
  DRAFT: 2,
  GENERATED: 2,
  COMPLETE: 3,
  VOIDED: 4,
};

export interface ContractListRow {
  id: string;
  status: ContractStatus;
  /** The contract's own title (`Contract.title`). */
  title: string;
  hasGeneratedPdf: boolean;
  hasSignedPdf: boolean;
  relationship: { id: string; name: string };
  /** When the client's wait started: out for signature only. */
  waitingSince: Date | null;
  lastReminderAt: Date | null;
  reminderCount: number;
  updatedAt: Date;
}

export async function listAllContracts(): Promise<ContractListRow[]> {
  const contracts = await prisma.contract.findMany({
    select: {
      id: true,
      title: true,
      status: true,
      s3Key: true,
      signedS3Key: true,
      sentAt: true,
      lastReminderAt: true,
      reminderCount: true,
      updatedAt: true,
      clientRelationship: { select: { id: true, name: true } },
    },
  });

  return contracts
    .map((c) => ({
      id: c.id,
      status: c.status,
      title: c.title,
      hasGeneratedPdf: c.s3Key != null,
      hasSignedPdf: c.signedS3Key != null,
      relationship: c.clientRelationship,
      // The wait counts from the first send; a resend never resets it.
      waitingSince: c.status === "SENT_FOR_SIGNING" ? (c.sentAt ?? c.updatedAt) : null,
      lastReminderAt: c.lastReminderAt,
      reminderCount: c.reminderCount,
      updatedAt: c.updatedAt,
    }))
    .sort(
      (a, b) =>
        CONTRACT_RANK[a.status] - CONTRACT_RANK[b.status] ||
        byDateAsc(a.waitingSince, b.waitingSince) ||
        b.updatedAt.getTime() - a.updatedAt.getTime(),
    );
}

// ── A26 Payments ────────────────────────────────────────────────────────

export interface PaymentListRow {
  id: string;
  label: string;
  status: PaymentGateStatus;
  amount: { toString(): string } | null;
  currency: string;
  dueDate: Date | null;
  overdue: boolean;
  stripeUrl: string | null;
  /** The last "Send reminder" (Unit 17 R9); the button reads "Resent" for 24 hours. */
  lastReminderAt: Date | null;
  relationship: { id: string; name: string };
}

export interface PaymentTotals {
  /** Invoices sent and not yet paid (the same sum as Today). */
  outstanding: string | null;
  /** Unpaid payments whose due day has ended (New York time). */
  overdue: string | null;
  /** Payments paid (`paidAt`) since the first of this month in New York (the same sum as Today). */
  paidThisMonth: string | null;
}

function paymentRank(row: PaymentListRow): number {
  if (row.overdue) return 0;
  switch (row.status) {
    case "ATTACHED":
      return 1;
    case "PENDING":
      return 2;
    case "PAID":
      return 3;
    case "WAIVED":
      return 4;
  }
}

/**
 * Payment gate amounts summed per currency by the database (exact decimals,
 * no float sums), as "$1,500.00" or "$1,500.00 + €200.00". Null when nothing
 * with an amount matches. Today and A26 share it.
 */
export async function gateTotal(where: Prisma.PaymentGateWhereInput): Promise<string | null> {
  const groups = await prisma.paymentGate.groupBy({
    by: ["currency"],
    where,
    _sum: { amount: true },
    orderBy: { currency: "asc" },
  });
  const parts = groups.flatMap((g) => formatPaymentGateAmount(g._sum.amount, g.currency) ?? []);
  return parts.length > 0 ? parts.join(" + ") : null;
}

/** A26 lists paid and waived payments for this long after their last change. */
export const SETTLED_PAYMENT_LIST_DAYS = 90;

/**
 * A26: every unpaid payment, plus the paid and waived ones last changed in
 * the past `SETTLED_PAYMENT_LIST_DAYS` days (older ones stay on the client's
 * own Payments page). The totals come from the database over every gate.
 */
export async function listAllPayments(
  now: Date = new Date(),
): Promise<{ rows: PaymentListRow[]; totals: PaymentTotals }> {
  const [gates, outstanding, overdue, paidThisMonth] = await Promise.all([
    prisma.paymentGate.findMany({
      where: {
        OR: [
          { status: { in: ["PENDING", "ATTACHED"] } },
          { updatedAt: { gte: new Date(now.getTime() - SETTLED_PAYMENT_LIST_DAYS * DAY_MS) } },
        ],
      },
      select: {
        id: true,
        label: true,
        status: true,
        amount: true,
        currency: true,
        dueDate: true,
        stripeUrl: true,
        lastReminderAt: true,
        clientRelationship: { select: { id: true, name: true } },
      },
    }),
    gateTotal({ status: "ATTACHED" }),
    // The overdue rule (isPaymentGateOverdue) as a query: unpaid, due day ended in New York.
    gateTotal({ status: { in: ["PENDING", "ATTACHED"] }, dueDate: { lt: businessToday(now) } }),
    gateTotal({ status: "PAID", paidAt: { gte: businessMonthStart(now) } }),
  ]);

  const rows: PaymentListRow[] = gates
    .map(({ clientRelationship, ...g }) => ({
      ...g,
      overdue: isPaymentGateOverdue(g, now),
      relationship: clientRelationship,
    }))
    .sort(
      (a, b) =>
        paymentRank(a) - paymentRank(b) ||
        byDateAsc(a.dueDate, b.dueDate) ||
        a.label.localeCompare(b.label),
    );

  return { rows, totals: { outstanding, overdue, paidThisMonth } };
}

// ── A27 Subscriptions ───────────────────────────────────────────────────

const SUBSCRIPTION_RANK: Record<SubscriptionReferenceStatus, number> = {
  PAST_DUE: 0,
  AWAITING_PAYMENT: 1,
  ACTIVE: 2,
  PAUSED: 3,
  OVERRIDDEN: 4,
  CANCELED: 5,
};

export interface SubscriptionListRow {
  id: string;
  serviceType: string;
  status: SubscriptionReferenceStatus;
  currentPeriodEndsAt: Date | null;
  /** Unit 18 Stripe billing; null on a legacy record. */
  amountCents: number | null;
  currency: string;
  billingInterval: SubscriptionInterval | null;
  cancelAtPeriodEnd: boolean;
  relationship: { id: string; name: string; primaryContactEmail: string | null };
}

export async function listAllSubscriptions(): Promise<SubscriptionListRow[]> {
  const subscriptions = await prisma.subscriptionReference.findMany({
    select: {
      id: true,
      serviceType: true,
      status: true,
      currentPeriodEndsAt: true,
      amountCents: true,
      currency: true,
      billingInterval: true,
      cancelAtPeriodEnd: true,
      clientRelationship: { select: { id: true, name: true, primaryContactEmail: true } },
    },
  });

  return subscriptions
    .map(({ clientRelationship, ...s }) => ({ ...s, relationship: clientRelationship }))
    .sort(
      (a, b) =>
        SUBSCRIPTION_RANK[a.status] - SUBSCRIPTION_RANK[b.status] ||
        byDateAsc(a.currentPeriodEndsAt, b.currentPeriodEndsAt),
    );
}
