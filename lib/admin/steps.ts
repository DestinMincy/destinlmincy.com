import type { Prisma } from "@/lib/generated/prisma/client";
import type {
  ClientRelationshipLifecycle,
  ContractStatus,
  MilestoneApprovalAction,
  MilestoneStatus,
  PaymentGateStatus,
  PaymentGateType,
} from "@/lib/generated/prisma/enums";
import { formatPaymentGateAmount, isPaymentGateOverdue } from "@/lib/payment-gates/types";
import { reminderCoolingDown, reminderLine } from "@/lib/reminders";

/**
 * The "who moves next" rules behind admin Today (A01), the Relationships list
 * (A02, Next step / On / Needs action only) and the relationship overview
 * (A04, Next steps). Pure: every caller loads `STEP_SOURCE_SELECT` and passes
 * the rows in, so the three screens can never disagree.
 *
 * The client-side wait runs from when the item was FIRST sent (Unit 17 R6):
 * contract `sentAt`, gate `firstRequestedAt`, milestone `readyForReviewAt`.
 * A resend never resets it. Rows written before those columns existed fall
 * back to contract `updatedAt`, gate `createdAt`, milestone `updatedAt`.
 */

/** The wait reads red once it is older than this many days. */
export const WAIT_LATE_AFTER_DAYS = 14;

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Prisma `select` for one relationship's step inputs. Plain object on purpose.
 * Its `where` clauses do the filtering (no voided contracts, ATTACHED gates
 * only, no approved or complete milestones); `deriveSteps` relies on that.
 */
export const STEP_SOURCE_SELECT = {
  id: true,
  name: true,
  lifecycle: true,
  primaryContactName: true,
  contracts: {
    where: { status: { not: "VOIDED" } },
    select: {
      id: true,
      status: true,
      updatedAt: true,
      sentAt: true,
      lastReminderAt: true,
      reminderCount: true,
    },
  },
  paymentGates: {
    where: { status: "ATTACHED" },
    select: {
      id: true,
      label: true,
      status: true,
      paymentType: true,
      amount: true,
      currency: true,
      dueDate: true,
      createdAt: true,
      firstRequestedAt: true,
      lastReminderAt: true,
      reminderCount: true,
    },
  },
  milestones: {
    where: { status: { notIn: ["APPROVED", "COMPLETE"] } },
    select: {
      id: true,
      number: true,
      projectId: true,
      title: true,
      status: true,
      approvalRequired: true,
      updatedAt: true,
      readyForReviewAt: true,
      lastReminderAt: true,
      reminderCount: true,
      approvals: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { action: true, note: true },
      },
    },
  },
} satisfies Prisma.ClientRelationshipSelect;

export interface StepSource {
  id: string;
  name: string;
  lifecycle: ClientRelationshipLifecycle;
  primaryContactName: string | null;
  contracts: ({ id: string; status: ContractStatus; updatedAt: Date; sentAt: Date | null } & Reminders)[];
  paymentGates: ({
    id: string;
    label: string;
    status: PaymentGateStatus;
    paymentType: PaymentGateType;
    amount: { toString(): string } | null;
    currency: string;
    dueDate: Date | null;
    createdAt: Date;
    firstRequestedAt: Date | null;
  } & Reminders)[];
  milestones: ({
    id: string;
    /** The milestone's stored number in its project ("Approve milestone 3"). */
    number: number;
    projectId: string;
    title: string;
    status: MilestoneStatus;
    approvalRequired: boolean;
    updatedAt: Date;
    readyForReviewAt: Date | null;
    approvals: { action: MilestoneApprovalAction; note: string | null }[];
  } & Reminders)[];
}

/** Reminder tracking on contracts, gates and milestones (Unit 17 R6). */
export interface Reminders {
  lastReminderAt: Date | null;
  reminderCount: number;
}

interface StepBase {
  relationshipId: string;
  relationshipName: string;
}

export type YourStep = StepBase &
  (
    | { on: "you"; kind: "send-proposal" }
    | { on: "you"; kind: "generate-contract" }
    | {
        on: "you";
        kind: "changes-requested";
        milestoneId: string;
        projectId: string;
        title: string;
        note: string | null;
      }
  );

export type ClientStep = StepBase & {
  on: "client";
  /** When the item was first sent; the wait runs from here (module note). */
  since: Date;
  reminders: Reminders;
} & (
    | { kind: "contract-signing"; contractId: string }
    | {
        kind: "gate-unpaid";
        gateId: string;
        label: string;
        isDeposit: boolean;
        amount: string | null;
        dueDate: Date | null;
        overdue: boolean;
      }
    | {
        kind: "milestone-review";
        milestoneId: string;
        projectId: string;
        number: number;
        title: string;
      }
  );

export type Step = YourStep | ClientStep;

/** Steps for one relationship: yours first, then the client's, oldest first. */
export function deriveSteps(rel: StepSource, now: Date = new Date()): Step[] {
  const base = { relationshipId: rel.id, relationshipName: rel.name };
  const yours: YourStep[] = [];
  const theirs: ClientStep[] = [];

  for (const m of rel.milestones) {
    const latest = m.approvals[0];
    if (latest?.action === "CHANGES_REQUESTED" && m.status !== "READY_FOR_REVIEW") {
      yours.push({
        ...base,
        on: "you",
        kind: "changes-requested",
        milestoneId: m.id,
        projectId: m.projectId,
        title: m.title,
        note: latest.note,
      });
    }
    if (m.status === "READY_FOR_REVIEW" && m.approvalRequired) {
      theirs.push({
        ...base,
        on: "client",
        kind: "milestone-review",
        since: m.readyForReviewAt ?? m.updatedAt,
        reminders: { lastReminderAt: m.lastReminderAt, reminderCount: m.reminderCount },
        milestoneId: m.id,
        projectId: m.projectId,
        number: m.number,
        title: m.title,
      });
    }
  }

  if (rel.lifecycle === "CONTRACTED" && rel.contracts.length === 0) {
    yours.push({ ...base, on: "you", kind: "generate-contract" });
  }
  if (rel.lifecycle === "PROPOSAL") {
    yours.push({ ...base, on: "you", kind: "send-proposal" });
  }

  for (const c of rel.contracts) {
    if (c.status === "SENT_FOR_SIGNING") {
      theirs.push({
        ...base,
        on: "client",
        kind: "contract-signing",
        since: c.sentAt ?? c.updatedAt,
        reminders: { lastReminderAt: c.lastReminderAt, reminderCount: c.reminderCount },
        contractId: c.id,
      });
    }
  }

  for (const g of rel.paymentGates) {
    theirs.push({
      ...base,
      on: "client",
      kind: "gate-unpaid",
      since: g.firstRequestedAt ?? g.createdAt,
      reminders: { lastReminderAt: g.lastReminderAt, reminderCount: g.reminderCount },
      gateId: g.id,
      label: g.label,
      isDeposit: g.paymentType === "DEPOSIT",
      amount: formatPaymentGateAmount(g.amount, g.currency),
      dueDate: g.dueDate,
      overdue: isPaymentGateOverdue(g, now),
    });
  }

  theirs.sort((a, b) => a.since.getTime() - b.since.getTime());
  return [...yours, ...theirs];
}

/** Open balance: the ATTACHED gate amounts, summed per currency. */
export function openBalance(rel: Pick<StepSource, "paymentGates">): string | null {
  return sumAmounts(rel.paymentGates);
}

function sumAmounts(
  rows: { amount: { toString(): string } | null; currency: string }[],
): string | null {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.amount === null) continue;
    const value = Number(row.amount.toString());
    if (!Number.isFinite(value)) continue;
    const currency = row.currency || "USD";
    totals.set(currency, (totals.get(currency) ?? 0) + value);
  }
  if (totals.size === 0) return null;
  return [...totals]
    .map(([currency, total]) => formatPaymentGateAmount(total, currency))
    .join(" + ");
}

/** Today and A04 row heading. */
export function stepTitle(step: Step): string {
  switch (step.kind) {
    case "send-proposal":
      return "Send proposal";
    case "generate-contract":
      return "Generate contract";
    case "changes-requested":
      return `Changes requested on “${step.title}”`;
    case "contract-signing":
      return "Contract out for signature";
    case "gate-unpaid":
      return step.isDeposit ? "Deposit unpaid" : `${step.label} unpaid`;
    case "milestone-review":
      return "Milestone review";
  }
}

/** A02 "Next step" column: your own steps read as their title. */
export function stepShort(step: Step): string {
  switch (step.kind) {
    case "contract-signing":
      return "Sign contract";
    case "gate-unpaid":
      return step.isDeposit ? "Pay deposit" : `Pay ${step.label}`;
    case "milestone-review":
      return `Approve milestone ${step.number}`;
    default:
      return stepTitle(step);
  }
}

/** The id of the contract, payment gate or milestone a client step waits on. */
export function stepItemId(step: ClientStep): string {
  switch (step.kind) {
    case "contract-signing":
      return step.contractId;
    case "gate-unpaid":
      return step.gateId;
    case "milestone-review":
      return step.milestoneId;
  }
}

/** Where the step is worked on in admin. */
export function stepHref(step: Step): string {
  const base = `/admin/relationships/${step.relationshipId}`;
  switch (step.kind) {
    case "send-proposal":
      return base;
    case "generate-contract":
    case "contract-signing":
      return `${base}/contracts`;
    case "changes-requested":
    case "milestone-review":
      return `${base}/projects/${step.projectId}/milestones/${step.milestoneId}`;
    case "gate-unpaid":
      return `${base}/payment-gates`;
  }
}

export function elapsedDays(since: Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));
}

export function formatDays(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}

/** Red after 14 days; an overdue payment is red regardless of age. */
export function isWaitLate(step: ClientStep, now: Date = new Date()): boolean {
  if (step.kind === "gate-unpaid" && step.overdue) return true;
  return elapsedDays(step.since, now) > WAIT_LATE_AFTER_DAYS;
}

/**
 * The reminder line under a client wait: "Resent today", "Resent 2 times,
 * last on Nov 15"; payment gates read "Reminded ...". Null before any reminder.
 */
export function stepReminderLine(step: ClientStep, now: Date = new Date()): string | null {
  return reminderLine(step.kind === "gate-unpaid" ? "Reminded" : "Resent", step.reminders, now);
}

/** The Resend / Send reminder / Nudge reads as a disabled "Resent" for 24 hours. */
export function stepResentRecently(step: ClientStep, now: Date = new Date()): boolean {
  return reminderCoolingDown(step.reminders.lastReminderAt, now);
}
