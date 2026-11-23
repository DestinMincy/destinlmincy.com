import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import { PAYMENT_GATE_SATISFIED_STATUSES } from "@/lib/payment-gates/types";

/** The attached contract as the payment pages name it. */
const CONTRACT_NAME_SELECT = {
  id: true,
  status: true,
  title: true,
} satisfies Prisma.ContractSelect;

interface NamedContract {
  title: string;
}

/**
 * "Order system agreement": the contract's own title (`Contract.title`), the
 * same name A15's Contract column shows. It is set at generation and does
 * not change when the template is renamed.
 */
export function contractName(contract: NamedContract): string {
  return contract.title;
}

export interface ListPaymentGatesFilters {
  projectId?: string;
}

export async function listPaymentGates(
  clientRelationshipId: string,
  filters?: ListPaymentGatesFilters,
) {
  return prisma.paymentGate.findMany({
    where: {
      clientRelationshipId,
      ...(filters?.projectId
        ? ({ projectId: filters.projectId } satisfies Prisma.PaymentGateWhereInput)
        : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      project: { select: { id: true, name: true } },
      contract: { select: CONTRACT_NAME_SELECT },
    },
  });
}

export async function getPaymentGate(
  clientRelationshipId: string,
  paymentGateId: string,
) {
  return prisma.paymentGate.findFirst({
    where: { id: paymentGateId, clientRelationshipId },
    include: {
      project: { select: { id: true, name: true } },
      contract: { select: CONTRACT_NAME_SELECT },
    },
  });
}

export interface ContractOption {
  id: string;
  name: string;
}

/**
 * The relationship's contracts a gate can attach to (A21 "Attached
 * contract"), newest first. Voided contracts are left out unless the gate
 * already points at one.
 */
export async function listContractOptions(
  clientRelationshipId: string,
  currentContractId?: string | null,
): Promise<ContractOption[]> {
  const contracts = await prisma.contract.findMany({
    where: { clientRelationshipId },
    orderBy: { createdAt: "desc" },
    select: CONTRACT_NAME_SELECT,
  });
  return contracts
    .filter((c) => c.status !== "VOIDED" || c.id === currentContractId)
    .map((c) => ({ id: c.id, name: contractName(c) }));
}

export async function listPendingPaymentGates(clientRelationshipId: string) {
  return prisma.paymentGate.findMany({
    where: { clientRelationshipId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    select: { id: true, label: true, status: true, projectId: true },
  });
}

/**
 * Gates that stop a project from starting: flagged `requiredBeforeWork` and
 * not yet paid or waived.
 */
export async function listBlockingPaymentGates(
  clientRelationshipId: string,
  projectId: string,
) {
  return prisma.paymentGate.findMany({
    where: {
      clientRelationshipId,
      projectId,
      requiredBeforeWork: true,
      status: { notIn: [...PAYMENT_GATE_SATISFIED_STATUSES] },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true, status: true, dueDate: true },
  });
}

export type PaymentGateListItem = Awaited<
  ReturnType<typeof listPaymentGates>
>[number];

export type PaymentGateDetail = NonNullable<
  Awaited<ReturnType<typeof getPaymentGate>>
>;
