import type {
  DeliverableType,
  DeliverableVisibility,
  MilestoneApprovalAction,
  MilestoneStatus,
} from "@/lib/generated/prisma/enums";
import { retryWriteConflict } from "@/lib/client-work/retry";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";

// ── Milestones ───────────────────────────────────────────────────────────────

export interface ListMilestonesFilters {
  projectId?: string;
}

export async function listMilestones(
  relationshipId: string,
  filters?: ListMilestonesFilters,
) {
  return prisma.milestone.findMany({
    where: {
      clientRelationshipId: relationshipId,
      ...(filters?.projectId
        ? ({ projectId: filters.projectId } satisfies Prisma.MilestoneWhereInput)
        : {}),
    },
    orderBy: [{ targetDate: "asc" }, { createdAt: "asc" }],
    include: {
      project: { select: { id: true, name: true } },
      _count: { select: { deliverables: true } },
    },
  });
}

export async function getMilestone(id: string, relationshipId: string) {
  return prisma.milestone.findFirst({
    where: { id, clientRelationshipId: relationshipId },
    include: {
      approvals: { orderBy: { createdAt: "desc" } },
      deliverables: { orderBy: { createdAt: "asc" } },
      project: { select: { id: true, name: true } },
    },
  });
}

export interface CreateMilestoneInput {
  clientRelationshipId: string;
  projectId: string;
  title: string;
  status?: MilestoneStatus;
  targetDate?: Date | null;
  clientFacingUpdate?: string | null;
  paymentDependencyId?: string | null;
  approvalRequired?: boolean;
}

export type MilestoneWriteResult =
  | {
      status: "saved";
      id: string;
      /**
       * Set when this write switched "approval required" on for a milestone
       * that was already in review and stays there, and no reminder has gone
       * out in this review cycle. Carries the cycle's `readyForReviewAt`, so
       * the review email can be tied to that cycle.
       */
      approvalSwitchedOnInReview?: { readyForReviewAt: Date | null };
    }
  | { status: "project-missing" }
  | { status: "milestone-missing" }
  /** `paymentDependencyId` is outside the relationship or the milestone's project. */
  | { status: "payment-dependency-invalid" }
  /** The milestone changed after the caller read it. Nothing was written. */
  | { status: "stale" };

type MilestoneWriteClient = Pick<typeof prisma, "paymentGate">;

/**
 * A payment dependency must be a gate in the same relationship. When the gate
 * belongs to a project, that project must be the milestone's project.
 */
async function isPaymentDependencyInScope(
  client: MilestoneWriteClient,
  relationshipId: string,
  projectId: string,
  paymentGateId: string,
): Promise<boolean> {
  const gate = await client.paymentGate.findFirst({
    where: { id: paymentGateId, clientRelationshipId: relationshipId },
    select: { projectId: true },
  });
  return gate !== null && (gate.projectId === null || gate.projectId === projectId);
}

/**
 * Serializable, so a payment gate cannot move to another project between the
 * scope check and the milestone write.
 */
const SERIALIZABLE = { isolationLevel: "Serializable" } as const;

/**
 * Written when a milestone enters READY_FOR_REVIEW from another status (or is
 * created in it), the start of the admin Today review wait (Unit 17 R6). A
 * new review round also clears the previous round's reminders.
 */
function enterReview(now: Date = new Date()) {
  return {
    readyForReviewAt: now,
    lastReminderAt: null,
    reminderCount: 0,
  } satisfies Prisma.MilestoneUncheckedUpdateManyInput;
}

/**
 * Retried on a write conflict: a serialization failure, or two creates
 * colliding on the unique (projectId, number) index.
 */
export async function createMilestone(
  data: CreateMilestoneInput,
): Promise<MilestoneWriteResult> {
  return retryWriteConflict(() => createMilestoneOnce(data));
}

async function createMilestoneOnce(
  data: CreateMilestoneInput,
): Promise<MilestoneWriteResult> {
  return prisma.$transaction(async (tx): Promise<MilestoneWriteResult> => {
    const project = await tx.project.findFirst({
      where: { id: data.projectId, clientRelationshipId: data.clientRelationshipId },
      select: { id: true },
    });
    if (!project) return { status: "project-missing" };

    if (
      data.paymentDependencyId &&
      !(await isPaymentDependencyInScope(
        tx,
        data.clientRelationshipId,
        data.projectId,
        data.paymentDependencyId,
      ))
    ) {
      return { status: "payment-dependency-invalid" };
    }

    // One past the project's highest number. Numbers are never reassigned,
    // so a deleted milestone leaves a gap. The unique (projectId, number)
    // index and the serializable transaction stop two creates sharing one.
    const last = await tx.milestone.findFirst({
      where: { projectId: data.projectId },
      orderBy: { number: "desc" },
      select: { number: true },
    });

    const created = await tx.milestone.create({
      data: {
        clientRelationshipId: data.clientRelationshipId,
        projectId: data.projectId,
        number: (last?.number ?? 0) + 1,
        title: data.title,
        status: data.status ?? "PLANNED",
        targetDate: data.targetDate ?? null,
        clientFacingUpdate: data.clientFacingUpdate ?? null,
        paymentDependencyId: data.paymentDependencyId ?? null,
        approvalRequired: data.approvalRequired ?? false,
        ...(data.status === "READY_FOR_REVIEW" ? enterReview() : {}),
      },
      select: { id: true },
    });
    return { status: "saved", id: created.id };
  }, SERIALIZABLE);
}

export type UpdateMilestoneInput = Partial<
  Omit<CreateMilestoneInput, "clientRelationshipId">
>;

export interface UpdateMilestoneOptions {
  /** Restricts the update to a milestone under this project. */
  projectId?: string;
  /**
   * Optimistic-concurrency token: the milestone's `updatedAt` as the caller
   * read it. When given, a milestone changed since then is not overwritten.
   */
  expectedUpdatedAt?: Date;
}

export async function updateMilestone(
  id: string,
  relationshipId: string,
  data: UpdateMilestoneInput,
  options: UpdateMilestoneOptions = {},
): Promise<MilestoneWriteResult> {
  return retryWriteConflict(() => updateMilestoneOnce(id, relationshipId, data, options));
}

async function updateMilestoneOnce(
  id: string,
  relationshipId: string,
  data: UpdateMilestoneInput,
  options: UpdateMilestoneOptions,
): Promise<MilestoneWriteResult> {
  return prisma.$transaction(async (tx): Promise<MilestoneWriteResult> => {
    const current = await tx.milestone.findFirst({
      where: {
        id,
        clientRelationshipId: relationshipId,
        ...(options.projectId
          ? ({ projectId: options.projectId } satisfies Prisma.MilestoneWhereInput)
          : {}),
      },
      select: {
        projectId: true,
        updatedAt: true,
        status: true,
        approvalRequired: true,
        readyForReviewAt: true,
        reminderCount: true,
      },
    });
    if (!current) return { status: "milestone-missing" };

    if (
      options.expectedUpdatedAt &&
      current.updatedAt.getTime() !== options.expectedUpdatedAt.getTime()
    ) {
      return { status: "stale" };
    }

    const projectId = data.projectId ?? current.projectId;
    if (
      data.paymentDependencyId &&
      !(await isPaymentDependencyInScope(
        tx,
        relationshipId,
        projectId,
        data.paymentDependencyId,
      ))
    ) {
      return { status: "payment-dependency-invalid" };
    }

    const updated = await tx.milestone.updateMany({
      where: {
        id,
        clientRelationshipId: relationshipId,
        ...(options.expectedUpdatedAt
          ? ({
              updatedAt: options.expectedUpdatedAt,
            } satisfies Prisma.MilestoneWhereInput)
          : {}),
      },
      data: {
        ...(data satisfies Pick<
          Prisma.MilestoneUncheckedUpdateManyInput,
          keyof UpdateMilestoneInput
        >),
        ...(data.status === "READY_FOR_REVIEW" && current.status !== "READY_FOR_REVIEW"
          ? enterReview()
          : {}),
      },
    });
    if (updated.count === 0) return { status: "stale" };

    // The client starts waiting on a review that was already open. A reminder
    // in this cycle means the client has been emailed about it already.
    const staysInReview =
      current.status === "READY_FOR_REVIEW" &&
      (data.status === undefined || data.status === "READY_FOR_REVIEW");
    const approvalSwitchedOn =
      staysInReview &&
      !current.approvalRequired &&
      data.approvalRequired === true &&
      current.reminderCount === 0;

    return {
      status: "saved",
      id,
      ...(approvalSwitchedOn
        ? { approvalSwitchedOnInReview: { readyForReviewAt: current.readyForReviewAt } }
        : {}),
    };
  }, SERIALIZABLE);
}

export type MilestoneDeleteResult =
  | { status: "deleted" }
  | { status: "milestone-missing" }
  /** The milestone has approval records. Nothing was deleted. */
  | { status: "has-approvals" };

/**
 * Deletes a milestone and the deliverables filed under it (A12).
 *
 * A milestone with approval records is never deleted: approvals and change
 * requests are the client's audit trail, and deleting the milestone would
 * take them with it. The other milestones in the project keep their numbers.
 *
 * Serializable, and the delete itself is conditional on there being no
 * approvals, so a client decision recorded while this runs is not lost.
 */
export async function deleteMilestone(
  id: string,
  relationshipId: string,
  projectId: string,
): Promise<MilestoneDeleteResult> {
  return retryWriteConflict(() => deleteMilestoneOnce(id, relationshipId, projectId));
}

async function deleteMilestoneOnce(
  id: string,
  relationshipId: string,
  projectId: string,
): Promise<MilestoneDeleteResult> {
  return prisma.$transaction(async (tx): Promise<MilestoneDeleteResult> => {
    const milestone = await tx.milestone.findFirst({
      where: { id, clientRelationshipId: relationshipId, projectId },
      select: { id: true, _count: { select: { approvals: true } } },
    });
    if (!milestone) return { status: "milestone-missing" };
    if (milestone._count.approvals > 0) return { status: "has-approvals" };

    // Deliverables restrict the delete of their milestone, so they go first.
    await tx.deliverable.deleteMany({
      where: { milestoneId: id, clientRelationshipId: relationshipId },
    });
    const deleted = await tx.milestone.deleteMany({
      where: {
        id,
        clientRelationshipId: relationshipId,
        projectId,
        approvals: { none: {} },
      },
    });
    if (deleted.count === 0) {
      // Throwing rolls the deliverable delete back.
      throw new Error("Milestone changed while it was being deleted.");
    }
    return { status: "deleted" };
  }, SERIALIZABLE);
}

// ── Milestone Approvals ──────────────────────────────────────────────────────

export interface AddMilestoneApprovalInput {
  milestoneId: string;
  clientRelationshipId: string;
  /**
   * Narrows the milestone to one project as well as the relationship. The
   * portal knows which project the client was looking at, so passing it stops
   * a milestone id from another project in the same relationship from being
   * acted on.
   */
  projectId?: string;
  actorClerkUserId: string;
  actorName?: string | null;
  action: MilestoneApprovalAction;
  note?: string | null;
}

/**
 * The only milestone status a client review may act on (Unit 11).
 *
 * A milestone has to be put up for review before it can be approved or sent
 * back. Without this check the approval path recorded an approval against any
 * milestone in any state, including one still planned or already complete.
 */
export const MILESTONE_REVIEWABLE_STATUS: MilestoneStatus = "READY_FOR_REVIEW";

export type MilestoneApprovalResult =
  /** The review was recorded and the milestone's status moved. */
  | { status: "recorded"; milestoneStatus: MilestoneStatus }
  /** No milestone with that id exists in this relationship/project. */
  | { status: "milestone-missing" }
  /** The milestone does not ask for client approval. */
  | { status: "approval-not-required" }
  /**
   * The milestone is not up for review. Carries its current status so the
   * caller can tell "not ready yet" from "already decided".
   */
  | { status: "not-reviewable"; milestoneStatus: MilestoneStatus };

/**
 * Records a client approval or change request and applies the status
 * transition Unit 11 specifies.
 *
 * Eligibility is enforced server-side, inside the same transaction as the
 * write, so two clients acting at once cannot both record a decision:
 *
 * - The milestone must belong to the given relationship (and project, when
 *   one is supplied), and its project must not be archived.
 * - `approvalRequired` must be set.
 * - The status must be READY_FOR_REVIEW.
 *
 * Transitions:
 *
 * - APPROVED moves the milestone to APPROVED.
 * - CHANGES_REQUESTED moves it back to IN_PROGRESS, so the work resumes and
 *   the milestone has to be put up for review again.
 *
 * Actor and timestamp are preserved on every `MilestoneApproval` row, and
 * rows are never updated or removed, so the review history is append-only.
 * A repeated or stale submission is rejected rather than recorded: the status
 * guard means only the first decision on a given review round takes effect.
 */
export async function addMilestoneApproval(
  data: AddMilestoneApprovalInput,
): Promise<MilestoneApprovalResult> {
  return prisma.$transaction(async (tx): Promise<MilestoneApprovalResult> => {
    const milestone = await tx.milestone.findFirst({
      where: {
        id: data.milestoneId,
        clientRelationshipId: data.clientRelationshipId,
        // An archived project is hidden from the portal, so its milestones
        // cannot be reviewed either.
        project: { status: { not: "ARCHIVED" } },
        ...(data.projectId
          ? ({ projectId: data.projectId } satisfies Prisma.MilestoneWhereInput)
          : {}),
      },
      select: { id: true, status: true, approvalRequired: true },
    });

    if (!milestone) return { status: "milestone-missing" };
    if (!milestone.approvalRequired) {
      return { status: "approval-not-required" };
    }
    if (milestone.status !== MILESTONE_REVIEWABLE_STATUS) {
      return { status: "not-reviewable", milestoneStatus: milestone.status };
    }

    const nextStatus: MilestoneStatus =
      data.action === "APPROVED" ? "APPROVED" : "IN_PROGRESS";

    // Conditional on the status just read, so a concurrent decision on the
    // same review round loses rather than both being applied.
    const moved = await tx.milestone.updateMany({
      where: {
        id: milestone.id,
        clientRelationshipId: data.clientRelationshipId,
        status: MILESTONE_REVIEWABLE_STATUS,
      },
      data: { status: nextStatus },
    });
    if (moved.count === 0) {
      return { status: "not-reviewable", milestoneStatus: milestone.status };
    }

    await tx.milestoneApproval.create({
      data: {
        milestoneId: data.milestoneId,
        clientRelationshipId: data.clientRelationshipId,
        actorClerkUserId: data.actorClerkUserId,
        actorName: data.actorName ?? null,
        action: data.action,
        note: data.note ?? null,
      },
      select: { id: true },
    });

    return { status: "recorded", milestoneStatus: nextStatus };
  });
}

// ── Deliverables ─────────────────────────────────────────────────────────────

export interface ListDeliverablesFilters {
  projectId?: string;
  milestoneId?: string;
  visibility?: DeliverableVisibility;
}

export async function listDeliverables(
  relationshipId: string,
  filters?: ListDeliverablesFilters,
) {
  return prisma.deliverable.findMany({
    where: {
      clientRelationshipId: relationshipId,
      ...(filters?.projectId
        ? ({ projectId: filters.projectId } satisfies Prisma.DeliverableWhereInput)
        : {}),
      ...(filters?.milestoneId
        ? ({
            milestoneId: filters.milestoneId,
          } satisfies Prisma.DeliverableWhereInput)
        : {}),
      ...(filters?.visibility
        ? ({
            visibility: filters.visibility,
          } satisfies Prisma.DeliverableWhereInput)
        : {}),
    },
    orderBy: { createdAt: "asc" },
    include: {
      project: { select: { id: true, name: true } },
      milestone: { select: { id: true, title: true } },
    },
  });
}

export interface CreateDeliverableInput {
  clientRelationshipId: string;
  projectId?: string | null;
  milestoneId?: string | null;
  label: string;
  url?: string | null;
  type?: DeliverableType;
  notes?: string | null;
  visibility?: DeliverableVisibility;
}

export async function createDeliverable(data: CreateDeliverableInput) {
  return prisma.deliverable.create({
    data: {
      clientRelationshipId: data.clientRelationshipId,
      projectId: data.projectId ?? null,
      milestoneId: data.milestoneId ?? null,
      label: data.label,
      url: data.url ?? null,
      type: data.type ?? "LINK",
      notes: data.notes ?? null,
      visibility: data.visibility ?? "CLIENT",
    },
    select: { id: true },
  });
}

export interface CreateProjectDeliverableInput {
  clientRelationshipId: string;
  projectId: string;
  milestoneId: string | null;
  label: string;
  url: string | null;
  type: DeliverableType;
  visibility: DeliverableVisibility;
}

export type DeliverableWriteResult =
  | { status: "saved"; id: string }
  | { status: "project-missing" }
  /** The milestone is not one of this project's milestones. */
  | { status: "milestone-missing" };

/**
 * Adds a link deliverable to a project (A14), optionally under one of that
 * project's milestones. The project must belong to the relationship and the
 * milestone to the project, so a deliverable can never be filed under another
 * client's or another project's milestone.
 */
export async function createProjectDeliverable(
  data: CreateProjectDeliverableInput,
): Promise<DeliverableWriteResult> {
  return prisma.$transaction(async (tx): Promise<DeliverableWriteResult> => {
    const project = await tx.project.findFirst({
      where: { id: data.projectId, clientRelationshipId: data.clientRelationshipId },
      select: { id: true },
    });
    if (!project) return { status: "project-missing" };

    if (data.milestoneId) {
      const milestone = await tx.milestone.findFirst({
        where: {
          id: data.milestoneId,
          clientRelationshipId: data.clientRelationshipId,
          projectId: data.projectId,
        },
        select: { id: true },
      });
      if (!milestone) return { status: "milestone-missing" };
    }

    const created = await tx.deliverable.create({
      data: {
        clientRelationshipId: data.clientRelationshipId,
        projectId: data.projectId,
        milestoneId: data.milestoneId,
        label: data.label,
        url: data.url,
        type: data.type,
        visibility: data.visibility,
      },
      select: { id: true },
    });
    return { status: "saved", id: created.id };
  });
}

export type UpdateDeliverableInput = Partial<
  Omit<CreateDeliverableInput, "clientRelationshipId">
>;

export async function updateDeliverable(
  id: string,
  relationshipId: string,
  data: UpdateDeliverableInput,
) {
  return prisma.deliverable.updateMany({
    where: { id, clientRelationshipId: relationshipId },
    data: data satisfies Pick<
      Prisma.DeliverableUncheckedUpdateManyInput,
      keyof UpdateDeliverableInput
    >,
  });
}

export type MilestoneListItem = Awaited<
  ReturnType<typeof listMilestones>
>[number];

export type MilestoneDetail = NonNullable<
  Awaited<ReturnType<typeof getMilestone>>
>;

export type DeliverableListItem = Awaited<
  ReturnType<typeof listDeliverables>
>[number];
