import type { ProjectStatus } from "@/lib/generated/prisma/enums";
import { retryWriteConflict } from "@/lib/client-work/retry";
import { projectStatusStartsWork } from "@/lib/client-work/types";
import { prisma, type TransactionClient } from "@/lib/db/client";
import { PAYMENT_GATE_SATISFIED_STATUSES } from "@/lib/payment-gates/types";

export interface ProjectWriteInput {
  applicationSiteId: string;
  name: string;
  status: ProjectStatus;
  summary: string | null;
  clientFacingDescription: string | null;
  createsNewAsset: boolean;
  startDate: Date | null;
  targetDate: Date | null;
}

export type ProjectWriteResult =
  | "saved"
  | "relationship-missing"
  | "project-missing"
  | "invalid-asset-selection"
  | "application-not-selectable"
  | "payment-gate-blocked";

async function applicationSiteIsSelectable(
  transaction: TransactionClient,
  clientRelationshipId: string,
  applicationSiteId: string,
  currentApplicationSiteId?: string | null,
): Promise<boolean> {
  if (!applicationSiteId) {
    return true;
  }

  const application = await transaction.applicationSite.findFirst({
    where: {
      id: applicationSiteId,
      clientRelationshipId,
      OR: [
        { status: "ACTIVE" },
        ...(currentApplicationSiteId === applicationSiteId
          ? [{ id: applicationSiteId }]
          : []),
      ],
    },
    select: { id: true },
  });

  return Boolean(application);
}

/**
 * A project cannot move from a not-started status into a started one while a
 * gate flagged `requiredBeforeWork` is still unpaid and not waived. Projects
 * that are already running are not pulled back by a gate added later; admin
 * sees that on the project page instead.
 */
async function startIsBlockedByPaymentGate(
  transaction: TransactionClient,
  clientRelationshipId: string,
  projectId: string,
  currentStatus: ProjectStatus,
  nextStatus: ProjectStatus,
): Promise<boolean> {
  if (!projectStatusStartsWork(nextStatus)) return false;
  if (projectStatusStartsWork(currentStatus)) return false;

  const blocking = await transaction.paymentGate.findFirst({
    where: {
      clientRelationshipId,
      projectId,
      requiredBeforeWork: true,
      status: { notIn: [...PAYMENT_GATE_SATISFIED_STATUSES] },
    },
    select: { id: true },
  });

  return Boolean(blocking);
}

/**
 * Serializable, because the checks inside guard rules no foreign key holds:
 * the chosen application or site is still active, and no required payment
 * gate is unpaid when work starts. A transaction that loses to a concurrent
 * one is retried from a fresh read instead of failing the save.
 */
const SERIALIZABLE = { isolationLevel: "Serializable" } as const;

export async function createProjectForRelationship(
  clientRelationshipId: string,
  input: ProjectWriteInput,
): Promise<ProjectWriteResult> {
  if (input.applicationSiteId && input.createsNewAsset) {
    return "invalid-asset-selection";
  }

  return retryWriteConflict(() => prisma.$transaction(
    async (transaction): Promise<ProjectWriteResult> => {
      const relationship = await transaction.clientRelationship.findUnique({
        where: { id: clientRelationshipId },
        select: { id: true },
      });

      if (!relationship) {
        return "relationship-missing";
      }

      if (
        !(await applicationSiteIsSelectable(
          transaction,
          clientRelationshipId,
          input.applicationSiteId,
        ))
      ) {
        return "application-not-selectable";
      }

      await transaction.project.create({
        data: {
          clientRelationshipId,
          applicationSiteId: input.applicationSiteId || null,
          name: input.name,
          status: input.status,
          summary: input.summary,
          clientFacingDescription: input.clientFacingDescription,
          createsNewAsset: input.createsNewAsset,
          startDate: input.startDate,
          targetDate: input.targetDate,
        },
        select: { id: true },
      });

      return "saved";
    },
    SERIALIZABLE,
  ));
}

export async function updateProjectForRelationship(
  clientRelationshipId: string,
  projectId: string,
  input: ProjectWriteInput,
): Promise<ProjectWriteResult> {
  return retryWriteConflict(() => prisma.$transaction(
    async (transaction): Promise<ProjectWriteResult> => {
      const existing = await transaction.project.findFirst({
        where: { id: projectId, clientRelationshipId },
        select: { id: true, applicationSiteId: true, status: true },
      });

      if (!existing) {
        return "project-missing";
      }

      if (
        await startIsBlockedByPaymentGate(
          transaction,
          clientRelationshipId,
          projectId,
          existing.status,
          input.status,
        )
      ) {
        return "payment-gate-blocked";
      }

      if (
        !(await applicationSiteIsSelectable(
          transaction,
          clientRelationshipId,
          input.applicationSiteId,
          existing.applicationSiteId,
        ))
      ) {
        return "application-not-selectable";
      }

      const result = await transaction.project.updateMany({
        where: { id: projectId, clientRelationshipId },
        data: {
          applicationSiteId: input.applicationSiteId || null,
          name: input.name,
          status: input.status,
          summary: input.summary,
          clientFacingDescription: input.clientFacingDescription,
          createsNewAsset: input.createsNewAsset,
          startDate: input.startDate,
          targetDate: input.targetDate,
        },
      });

      return result.count === 0 ? "project-missing" : "saved";
    },
    SERIALIZABLE,
  ));
}
