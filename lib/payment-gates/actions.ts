"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAdminUser } from "@/lib/auth/require-admin";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import { queueNotification } from "@/lib/notifications/dispatch";
import { notifyPaymentRequested } from "@/lib/notifications/events";
import type {
  DeletePaymentGateState,
  PaymentGateFieldName,
  PaymentGateFormState,
  PaymentGateFormValues,
  PaymentGateStatus,
  PaymentGateType,
} from "@/lib/payment-gates/types";
import {
  PAYMENT_GATE_STATUS_VALUES,
  PAYMENT_GATE_TYPE_VALUES,
  nextPaidAt,
} from "@/lib/payment-gates/types";

const NOT_AUTHORIZED = "You are not authorized to do that.";
const SAVE_ERROR = "Something went wrong while saving. Try again.";
const DELETE_ERROR = "Something went wrong while deleting. Try again.";
const GATE_GONE = "That payment gate no longer exists.";
const PROJECT_HELD_BY_MILESTONE =
  "A milestone depends on this payment. Keep it on that milestone’s project.";
const CONTRACT_NOT_SELECTABLE = "Pick a contract from this relationship.";
const DELETE_REFUSED_PAID = "A paid payment can’t be deleted.";
const DELETE_REFUSED_DEPENDENCY =
  "A milestone depends on this payment. Remove that dependency first.";

/**
 * Serializable, matching the milestone writes in `lib/milestones/queries.ts`:
 * a milestone cannot take this gate as its payment dependency between the
 * dependency check and the gate write.
 */
const SERIALIZABLE = { isolationLevel: "Serializable" } as const;
const MAX_LABEL_LENGTH = 200;
const MAX_STRIPE_ID_LENGTH = 255;
const MAX_STRIPE_URL_LENGTH = 2048;
/** Matches the Decimal(12, 2) column: ten integer digits, two fractional. */
const MAX_AMOUNT = 9_999_999_999.99;

type FieldErrors = Partial<Record<PaymentGateFieldName, string>>;

function paymentGatesPath(clientRelationshipId: string): string {
  return `/admin/relationships/${clientRelationshipId}/payment-gates`;
}

function revalidatePaymentGates(
  clientRelationshipId: string,
  projectIds: Array<string | null | undefined>,
): void {
  revalidatePath(paymentGatesPath(clientRelationshipId));
  revalidatePath(`/admin/relationships/${clientRelationshipId}`);
  for (const projectId of new Set(projectIds)) {
    if (projectId) {
      revalidatePath(
        `/admin/relationships/${clientRelationshipId}/projects/${projectId}`,
      );
    }
  }
  revalidatePath("/portal");
  revalidatePath("/portal/payments");
}

function readString(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function isPaymentGateStatus(value: string): value is PaymentGateStatus {
  return (PAYMENT_GATE_STATUS_VALUES as string[]).includes(value);
}

function isPaymentGateType(value: string): value is PaymentGateType {
  return (PAYMENT_GATE_TYPE_VALUES as string[]).includes(value);
}

function isValidDateInput(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** A pasted payment link must be Stripe's: https on stripe.com or a subdomain. */
function isStripeUrl(value: string): boolean {
  const url = URL.parse(value);
  return (
    url?.protocol === "https:" &&
    (url.hostname === "stripe.com" || url.hostname.endsWith(".stripe.com"))
  );
}

interface ParsedPaymentGateForm {
  values: PaymentGateFormValues;
  errors: FieldErrors;
}

/**
 * Validates a payment gate form at the boundary. Every field that has a
 * problem gets its own message so the form can show them inline.
 */
function parsePaymentGateForm(formData: FormData): ParsedPaymentGateForm {
  const label = readString(formData, "label");
  const projectId = readString(formData, "projectId");
  const contractId = readString(formData, "contractId");
  const statusRaw = readString(formData, "status") || "PENDING";
  const paymentTypeRaw = readString(formData, "paymentType") || "FULL_UPFRONT";
  const amount = readString(formData, "amount");
  const currency = (readString(formData, "currency") || "USD").toUpperCase();
  const dueDate = readString(formData, "dueDate");
  const requiredBeforeWorkRaw = formData.get("requiredBeforeWork");
  const requiredBeforeWork =
    requiredBeforeWorkRaw === "true" ||
    requiredBeforeWorkRaw === "on" ||
    requiredBeforeWorkRaw === "1";
  const stripeUrl = readString(formData, "stripeUrl");
  const stripeId = readString(formData, "stripeId");

  const errors: FieldErrors = {};

  if (!label) {
    errors.label = "Label is required.";
  } else if (label.length > MAX_LABEL_LENGTH) {
    errors.label = `Label must be ${MAX_LABEL_LENGTH} characters or fewer.`;
  }

  if (!isPaymentGateStatus(statusRaw)) {
    errors.status = "Pick a status from the list.";
  }

  if (!isPaymentGateType(paymentTypeRaw)) {
    errors.paymentType = "Pick a payment type from the list.";
  }

  if (amount) {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed < 0) {
      errors.amount = "Amount must be zero or a positive number.";
    } else if (parsed > MAX_AMOUNT) {
      errors.amount = "Amount is too large.";
    } else if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
      errors.amount = "Amount can have at most two decimal places.";
    }
  }

  if (!/^[A-Z]{3}$/.test(currency)) {
    errors.currency = "Currency must be a three-letter code like USD.";
  }

  if (dueDate && !isValidDateInput(dueDate)) {
    errors.dueDate = "Enter the due date as YYYY-MM-DD.";
  }

  if (stripeUrl) {
    if (stripeUrl.length > MAX_STRIPE_URL_LENGTH) {
      errors.stripeUrl = "Stripe URL is too long.";
    } else if (!isStripeUrl(stripeUrl)) {
      errors.stripeUrl = "Stripe URL must be an https:// link on stripe.com.";
    }
  }

  if (stripeId.length > MAX_STRIPE_ID_LENGTH) {
    errors.stripeId = `Stripe ID must be ${MAX_STRIPE_ID_LENGTH} characters or fewer.`;
  }

  if (statusRaw === "ATTACHED" && !stripeUrl && !errors.stripeUrl) {
    errors.stripeUrl =
      "Add the Stripe invoice or payment link URL before marking this attached.";
  }

  return {
    values: {
      label,
      projectId,
      contractId,
      status: isPaymentGateStatus(statusRaw) ? statusRaw : "PENDING",
      paymentType: isPaymentGateType(paymentTypeRaw)
        ? paymentTypeRaw
        : "FULL_UPFRONT",
      amount,
      currency,
      dueDate,
      requiredBeforeWork,
      stripeUrl,
      stripeId,
    },
    errors,
  };
}

/**
 * A gate may only attach to a project in the same relationship. Archived
 * projects are not selectable unless the gate is already attached to one.
 */
async function projectIsSelectable(
  clientRelationshipId: string,
  projectId: string,
  currentProjectId?: string | null,
): Promise<boolean> {
  if (!projectId) return true;

  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      clientRelationshipId,
      ...(currentProjectId === projectId
        ? {}
        : ({ status: { not: "ARCHIVED" } } satisfies Prisma.ProjectWhereInput)),
    },
    select: { id: true },
  });

  return Boolean(project);
}

/**
 * A gate may only attach to a contract in the same relationship (the compound
 * foreign key enforces the same rule). Voided contracts are not selectable
 * unless the gate is already attached to one.
 */
async function contractIsSelectable(
  clientRelationshipId: string,
  contractId: string,
  currentContractId?: string | null,
): Promise<boolean> {
  if (!contractId) return true;

  const contract = await prisma.contract.findFirst({
    where: {
      id: contractId,
      clientRelationshipId,
      ...(currentContractId === contractId
        ? {}
        : ({ status: { not: "VOIDED" } } satisfies Prisma.ContractWhereInput)),
    },
    select: { id: true },
  });

  return Boolean(contract);
}

/**
 * `PaymentGate.firstRequestedAt` is when the gate first became ATTACHED, the
 * start of the admin Today wait (Unit 17 R6). Written once: the condition on
 * null keeps a later re-attach from resetting it. True when this call wrote
 * it, which makes this the gate's first ATTACHED.
 */
async function markFirstRequested(
  clientRelationshipId: string,
  paymentGateId: string,
): Promise<boolean> {
  const marked = await prisma.paymentGate.updateMany({
    where: { id: paymentGateId, clientRelationshipId, firstRequestedAt: null },
    data: { firstRequestedAt: new Date() },
  });
  return marked.count === 1;
}

/**
 * Board copy "You’ll get an email when something needs you" (Unit 17 R9):
 * the client hears about a payment once, when the gate first becomes
 * ATTACHED with its Stripe link (ATTACHED always requires one). Runs after
 * the response and never fails the save.
 */
function notifyFirstRequest(clientRelationshipId: string, paymentGateId: string): void {
  queueNotification("payment requested", () =>
    notifyPaymentRequested(clientRelationshipId, paymentGateId),
  );
}

function toPersistedData(values: PaymentGateFormValues) {
  return {
    label: values.label,
    status: values.status,
    paymentType: values.paymentType,
    projectId: values.projectId || null,
    contractId: values.contractId || null,
    amount: values.amount ? values.amount : null,
    currency: values.currency,
    dueDate: values.dueDate ? new Date(`${values.dueDate}T00:00:00Z`) : null,
    requiredBeforeWork: values.requiredBeforeWork,
    stripeUrl: values.stripeUrl || null,
    stripeId: values.stripeId || null,
  } satisfies Prisma.PaymentGateUncheckedUpdateManyInput;
}

export async function createPaymentGateAction(
  clientRelationshipId: string,
  prevState: PaymentGateFormState,
  formData: FormData,
): Promise<PaymentGateFormState> {
  if (!(await getAdminUser())) {
    return { status: "error", values: prevState.values, errors: {}, formError: NOT_AUTHORIZED };
  }

  const { values, errors } = parsePaymentGateForm(formData);
  if (Object.keys(errors).length > 0) {
    return { status: "error", values, errors };
  }

  try {
    const [relationship, projectOk, contractOk] = await Promise.all([
      prisma.clientRelationship.findUnique({
        where: { id: clientRelationshipId },
        select: { id: true },
      }),
      projectIsSelectable(clientRelationshipId, values.projectId),
      contractIsSelectable(clientRelationshipId, values.contractId),
    ]);
    if (!relationship) {
      return {
        status: "error",
        values,
        errors: {},
        formError: "That relationship no longer exists.",
      };
    }

    if (!projectOk) {
      return {
        status: "error",
        values,
        errors: { projectId: "Pick an active project from this relationship." },
      };
    }

    if (!contractOk) {
      return {
        status: "error",
        values,
        errors: { contractId: CONTRACT_NOT_SELECTABLE },
      };
    }

    const created = await prisma.paymentGate.create({
      data: {
        clientRelationshipId,
        ...toPersistedData(values),
        paidAt: nextPaidAt(null, values.status),
        ...(values.status === "ATTACHED"
          ? ({
              firstRequestedAt: new Date(),
            } satisfies Prisma.PaymentGateUncheckedUpdateManyInput)
          : {}),
      },
      select: { id: true },
    });
    if (values.status === "ATTACHED") {
      notifyFirstRequest(clientRelationshipId, created.id);
    }
  } catch (error: unknown) {
    console.error("Failed to create payment gate", error);
    return { status: "error", values, errors: {}, formError: SAVE_ERROR };
  }

  revalidatePaymentGates(clientRelationshipId, [values.projectId]);
  redirect(paymentGatesPath(clientRelationshipId));
}

export async function updatePaymentGateAction(
  clientRelationshipId: string,
  paymentGateId: string,
  prevState: PaymentGateFormState,
  formData: FormData,
): Promise<PaymentGateFormState> {
  if (!(await getAdminUser())) {
    return { status: "error", values: prevState.values, errors: {}, formError: NOT_AUTHORIZED };
  }

  const { values, errors } = parsePaymentGateForm(formData);
  if (Object.keys(errors).length > 0) {
    return { status: "error", values, errors };
  }

  let previousProjectId: string | null = null;

  try {
    const existing = await prisma.paymentGate.findFirst({
      where: { id: paymentGateId, clientRelationshipId },
      select: { id: true, projectId: true, contractId: true, status: true, paidAt: true },
    });
    if (!existing) {
      return { status: "error", values, errors: {}, formError: GATE_GONE };
    }
    previousProjectId = existing.projectId;

    const [projectOk, contractOk] = await Promise.all([
      projectIsSelectable(clientRelationshipId, values.projectId, existing.projectId),
      contractIsSelectable(clientRelationshipId, values.contractId, existing.contractId),
    ]);
    if (!projectOk) {
      return {
        status: "error",
        values,
        errors: { projectId: "Pick an active project from this relationship." },
      };
    }

    if (!contractOk) {
      return {
        status: "error",
        values,
        errors: { contractId: CONTRACT_NOT_SELECTABLE },
      };
    }

    const nextProjectId = values.projectId || null;
    const outcome = await prisma.$transaction(async (tx) => {
      // A milestone's payment dependency must be a gate with no project or on
      // the milestone's own project (lib/milestones/queries.ts). Moving the
      // gate onto a different project would break that after the fact.
      if (nextProjectId && nextProjectId !== existing.projectId) {
        const stranded = await tx.milestone.count({
          where: {
            clientRelationshipId,
            paymentDependencyId: paymentGateId,
            projectId: { not: nextProjectId },
          },
        });
        if (stranded > 0) return "held" as const;
      }
      const result = await tx.paymentGate.updateMany({
        where: { id: paymentGateId, clientRelationshipId },
        data: {
          ...toPersistedData(values),
          paidAt: nextPaidAt(existing, values.status),
        },
      });
      return result.count === 0 ? ("gone" as const) : ("saved" as const);
    }, SERIALIZABLE);

    if (outcome === "held") {
      return {
        status: "error",
        values,
        errors: { projectId: PROJECT_HELD_BY_MILESTONE },
      };
    }
    if (outcome === "gone") {
      return { status: "error", values, errors: {}, formError: GATE_GONE };
    }
    if (
      values.status === "ATTACHED" &&
      (await markFirstRequested(clientRelationshipId, paymentGateId))
    ) {
      notifyFirstRequest(clientRelationshipId, paymentGateId);
    }
  } catch (error: unknown) {
    console.error("Failed to update payment gate", error);
    return { status: "error", values, errors: {}, formError: SAVE_ERROR };
  }

  revalidatePaymentGates(clientRelationshipId, [
    previousProjectId,
    values.projectId,
  ]);
  redirect(paymentGatesPath(clientRelationshipId));
}

export interface UpdatePaymentGateStatusState {
  status: "idle" | "error";
  error?: string;
}

export async function updatePaymentGateStatusAction(
  clientRelationshipId: string,
  paymentGateId: string,
  _prevState: UpdatePaymentGateStatusState,
  formData: FormData,
): Promise<UpdatePaymentGateStatusState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", error: NOT_AUTHORIZED };

  const statusRaw = readString(formData, "status");
  if (!isPaymentGateStatus(statusRaw)) {
    return { status: "error", error: "Invalid status value." };
  }

  let projectId: string | null = null;

  try {
    const existing = await prisma.paymentGate.findFirst({
      where: { id: paymentGateId, clientRelationshipId },
      select: { projectId: true, stripeUrl: true, status: true, paidAt: true },
    });
    if (!existing) {
      return { status: "error", error: "Payment gate not found." };
    }
    projectId = existing.projectId;

    if (statusRaw === "ATTACHED" && !existing.stripeUrl) {
      return {
        status: "error",
        error: "Add a Stripe URL before marking this gate attached.",
      };
    }
    // A link saved before the stripe.com rule is checked again before the
    // client is shown it as the Pay link.
    if (statusRaw === "ATTACHED" && !isStripeUrl(existing.stripeUrl!)) {
      return {
        status: "error",
        error: "The saved Stripe URL is not a stripe.com link. Edit it first.",
      };
    }

    const result = await prisma.paymentGate.updateMany({
      where: { id: paymentGateId, clientRelationshipId },
      data: { status: statusRaw, paidAt: nextPaidAt(existing, statusRaw) },
    });
    if (result.count === 0) {
      return { status: "error", error: "Payment gate not found." };
    }
    if (
      statusRaw === "ATTACHED" &&
      (await markFirstRequested(clientRelationshipId, paymentGateId))
    ) {
      notifyFirstRequest(clientRelationshipId, paymentGateId);
    }
  } catch (error: unknown) {
    console.error("Failed to update payment gate status", error);
    return { status: "error", error: SAVE_ERROR };
  }

  revalidatePaymentGates(clientRelationshipId, [projectId]);
  return { status: "idle" };
}

/**
 * A21 Delete. Refused while the gate is PAID (it is a payment record) or
 * while a milestone names it as its payment dependency (nothing in the
 * database would stop the milestone pointing at a missing gate).
 */
export async function deletePaymentGateAction(
  clientRelationshipId: string,
  paymentGateId: string,
  _prevState: DeletePaymentGateState,
  _formData: FormData,
): Promise<DeletePaymentGateState> {
  const admin = await getAdminUser();
  if (!admin) return { error: NOT_AUTHORIZED };

  let projectId: string | null = null;

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const existing = await tx.paymentGate.findFirst({
        where: { id: paymentGateId, clientRelationshipId },
        select: { status: true, projectId: true },
      });
      if (!existing) return "gone" as const;
      projectId = existing.projectId;
      if (existing.status === "PAID") return "paid" as const;

      const dependents = await tx.milestone.count({
        where: { clientRelationshipId, paymentDependencyId: paymentGateId },
      });
      if (dependents > 0) return "dependency" as const;

      const result = await tx.paymentGate.deleteMany({
        where: { id: paymentGateId, clientRelationshipId, status: { not: "PAID" } },
      });
      return result.count === 0 ? ("gone" as const) : ("deleted" as const);
    }, SERIALIZABLE);

    if (outcome === "gone") return { error: GATE_GONE };
    if (outcome === "paid") return { error: DELETE_REFUSED_PAID };
    if (outcome === "dependency") return { error: DELETE_REFUSED_DEPENDENCY };
  } catch (error: unknown) {
    console.error("Failed to delete payment gate", error);
    return { error: DELETE_ERROR };
  }

  revalidatePaymentGates(clientRelationshipId, [projectId]);
  redirect(paymentGatesPath(clientRelationshipId));
}
