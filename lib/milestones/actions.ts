"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAdminUser } from "@/lib/auth/require-admin";
import {
  dateInputToDate,
  isDateInput,
  isHttpUrl,
  readField,
} from "@/lib/client-work/validation";
import {
  createMilestone,
  createProjectDeliverable,
  deleteMilestone,
  updateMilestone,
  type MilestoneWriteResult,
} from "@/lib/milestones/queries";
import { queueNotification } from "@/lib/notifications/dispatch";
import {
  notifyMilestoneApprovalSwitchedOn,
  notifyMilestoneReadyForReview,
} from "@/lib/notifications/events";
import type {
  DeleteMilestoneState,
  DeliverableFormState,
  DeliverableFormValues,
  MilestoneFormState,
  MilestoneFormValues,
} from "@/lib/milestones/types";
import {
  DELIVERABLE_TYPE_VALUES,
  DELIVERABLE_VISIBILITY_VALUES,
  MILESTONE_STATUS_VALUES,
} from "@/lib/milestones/types";

const NOT_AUTHORIZED = "You are not authorized to do that.";
const SAVE_ERROR = "Something went wrong while saving. Try again.";

function milestonesPath(
  clientRelationshipId: string,
  projectId: string,
): string {
  return `/admin/relationships/${clientRelationshipId}/projects/${projectId}/milestones`;
}

function deliverablesPath(
  clientRelationshipId: string,
  projectId: string,
): string {
  return `/admin/relationships/${clientRelationshipId}/projects/${projectId}`;
}

const CLIENT_UPDATE_MAX_LENGTH = 4000;

function parseMilestoneForm(formData: FormData): {
  values: MilestoneFormValues;
  errors: MilestoneFormState["errors"];
} {
  const title = readField(formData, "title");
  // A form with no status field means the default; a value that is not a
  // status is an error, never a silent PLANNED.
  const statusRaw = readField(formData, "status") || "PLANNED";
  const status = MILESTONE_STATUS_VALUES.find((value) => value === statusRaw);
  const targetDate = readField(formData, "targetDate");
  const clientFacingUpdate = readField(formData, "clientFacingUpdate");

  const errors: MilestoneFormState["errors"] = {};

  if (!title) errors.title = "Title is required.";
  if (title.length > 200)
    errors.title = "Title must be 200 characters or fewer.";
  if (!status) errors.status = "Pick a status from the list.";
  if (targetDate && !isDateInput(targetDate)) {
    errors.targetDate = "Enter a valid target date.";
  }
  if (clientFacingUpdate.length > CLIENT_UPDATE_MAX_LENGTH) {
    errors.clientFacingUpdate = `Keep the client-facing update under ${CLIENT_UPDATE_MAX_LENGTH} characters.`;
  }

  return {
    values: {
      title,
      status: status ?? "PLANNED",
      targetDate,
      clientFacingUpdate,
      paymentDependencyId: readField(formData, "paymentDependencyId"),
      approvalRequired: formData.get("approvalRequired") === "true",
    },
    errors,
  };
}

const PAYMENT_DEPENDENCY_INVALID =
  "Choose a payment gate from this relationship and this milestone's project.";
const STALE_MILESTONE =
  "This milestone changed after you opened it. Reloading discards your unsaved edits here, so copy anything you need, then reload and save again.";

/** Maps a non-saved write result to the form state the page renders. */
function writeFailure(
  result: Exclude<MilestoneWriteResult, { status: "saved" }>,
  values: MilestoneFormValues,
): MilestoneFormState {
  switch (result.status) {
    case "payment-dependency-invalid":
      return {
        status: "error",
        values,
        errors: { paymentDependencyId: PAYMENT_DEPENDENCY_INVALID },
      };
    case "stale":
      return { status: "error", values, errors: {}, formError: STALE_MILESTONE };
    case "project-missing":
      return {
        status: "error",
        values,
        errors: {},
        formError: "That project no longer exists.",
      };
    case "milestone-missing":
      return {
        status: "error",
        values,
        errors: {},
        formError: "That milestone no longer exists.",
      };
  }
}

function milestoneData(values: MilestoneFormValues) {
  return {
    title: values.title,
    status: values.status,
    targetDate: dateInputToDate(values.targetDate),
    clientFacingUpdate: values.clientFacingUpdate || null,
    paymentDependencyId: values.paymentDependencyId || null,
    approvalRequired: values.approvalRequired,
  };
}

/**
 * Board copy "You’ll get an email when something needs you" (Unit 17 R9): a
 * milestone that needs approval and was saved as READY_FOR_REVIEW. The event
 * itself sends only when this write is what put it into review (its
 * `readyForReviewAt` is not older than `writeStartedAt`), so re-saving a
 * milestone already in review emails nobody. Runs after the response.
 */
function notifyIfEnteredReview(
  clientRelationshipId: string,
  milestoneId: string,
  values: MilestoneFormValues,
  writeStartedAt: Date,
): void {
  if (values.status !== "READY_FOR_REVIEW" || !values.approvalRequired) return;
  queueNotification("milestone ready for review", () =>
    notifyMilestoneReadyForReview(clientRelationshipId, milestoneId, writeStartedAt),
  );
}

export async function createMilestoneAction(
  clientRelationshipId: string,
  projectId: string,
  _prevState: MilestoneFormState,
  formData: FormData,
): Promise<MilestoneFormState> {
  const admin = await getAdminUser();
  const { values, errors } = parseMilestoneForm(formData);

  if (!admin) {
    return { status: "error", values, errors: {}, formError: NOT_AUTHORIZED };
  }

  if (Object.keys(errors).length > 0) {
    return { status: "error", values, errors };
  }

  try {
    const writeStartedAt = new Date();
    const result = await createMilestone({
      clientRelationshipId,
      projectId,
      ...milestoneData(values),
    });
    if (result.status !== "saved") return writeFailure(result, values);
    notifyIfEnteredReview(clientRelationshipId, result.id, values, writeStartedAt);
  } catch (error: unknown) {
    console.error("Failed to create milestone", error);
    return { status: "error", values, errors: {}, formError: SAVE_ERROR };
  }

  revalidatePath(milestonesPath(clientRelationshipId, projectId));
  redirect(milestonesPath(clientRelationshipId, projectId));
}

export async function updateMilestoneAction(
  milestoneId: string,
  clientRelationshipId: string,
  projectId: string,
  _prevState: MilestoneFormState,
  formData: FormData,
): Promise<MilestoneFormState> {
  const admin = await getAdminUser();
  const { values, errors } = parseMilestoneForm(formData);

  if (!admin) {
    return { status: "error", values, errors: {}, formError: NOT_AUTHORIZED };
  }

  if (Object.keys(errors).length > 0) {
    return { status: "error", values, errors };
  }

  const tokenRaw = String(formData.get("concurrencyToken") ?? "").trim();
  const expectedUpdatedAt = tokenRaw ? new Date(tokenRaw) : null;
  if (!expectedUpdatedAt || Number.isNaN(expectedUpdatedAt.getTime())) {
    return { status: "error", values, errors: {}, formError: STALE_MILESTONE };
  }

  try {
    const writeStartedAt = new Date();
    const result = await updateMilestone(
      milestoneId,
      clientRelationshipId,
      milestoneData(values),
      { projectId, expectedUpdatedAt },
    );
    if (result.status !== "saved") return writeFailure(result, values);
    if (result.approvalSwitchedOnInReview) {
      // Already in review: this save is what asks the client to approve.
      const { readyForReviewAt } = result.approvalSwitchedOnInReview;
      queueNotification("milestone ready for review", () =>
        notifyMilestoneApprovalSwitchedOn(clientRelationshipId, milestoneId, readyForReviewAt),
      );
    } else {
      notifyIfEnteredReview(clientRelationshipId, milestoneId, values, writeStartedAt);
    }
  } catch (error: unknown) {
    console.error("Failed to update milestone", error);
    return { status: "error", values, errors: {}, formError: SAVE_ERROR };
  }

  revalidatePath(milestonesPath(clientRelationshipId, projectId));
  redirect(milestonesPath(clientRelationshipId, projectId));
}

/**
 * "Delete milestone" (A12). Admin only, and scoped to the relationship and
 * project in the URL. A milestone with approval records is refused: they are
 * the client's audit trail. Otherwise the milestone and its deliverables go,
 * and the project's other milestones keep their numbers.
 */
export async function deleteMilestoneAction(
  milestoneId: string,
  clientRelationshipId: string,
  projectId: string,
  _prevState: DeleteMilestoneState,
  _formData: FormData,
): Promise<DeleteMilestoneState> {
  if (!(await getAdminUser())) {
    return { error: NOT_AUTHORIZED };
  }

  try {
    const result = await deleteMilestone(milestoneId, clientRelationshipId, projectId);
    if (result.status === "has-approvals") {
      return {
        error:
          "This milestone has approval history from the client, so it cannot be deleted.",
      };
    }
    if (result.status === "milestone-missing") {
      return { error: "That milestone no longer exists." };
    }
  } catch (error: unknown) {
    console.error("Failed to delete milestone", error);
    return { error: "Something went wrong. Try again." };
  }

  revalidatePath(milestonesPath(clientRelationshipId, projectId));
  revalidatePath(deliverablesPath(clientRelationshipId, projectId));
  redirect(milestonesPath(clientRelationshipId, projectId));
}

const DELIVERABLE_URL_MAX_LENGTH = 2000;

/**
 * A14 fields: label, type, visible to, and an optional link. The link must be
 * http or https because the portal renders it as an anchor for the client.
 */
function parseDeliverableForm(formData: FormData): {
  values: DeliverableFormValues;
  errors: DeliverableFormState["errors"];
} {
  const label = String(formData.get("label") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const typeRaw = String(formData.get("type") ?? "LINK");
  const visibilityRaw = String(formData.get("visibility") ?? "CLIENT");

  const type = DELIVERABLE_TYPE_VALUES.find((value) => value === typeRaw);
  const visibility = DELIVERABLE_VISIBILITY_VALUES.find(
    (value) => value === visibilityRaw,
  );

  const errors: DeliverableFormState["errors"] = {};
  if (!label) errors.label = "Label is required.";
  if (label.length > 200)
    errors.label = "Label must be 200 characters or fewer.";
  if (!type) errors.type = "Pick a type from the list.";
  if (!visibility) errors.visibility = "Pick who can see it from the list.";
  if (url.length > DELIVERABLE_URL_MAX_LENGTH) {
    errors.url = `Keep the URL under ${DELIVERABLE_URL_MAX_LENGTH} characters.`;
  } else if (url && !isHttpUrl(url)) {
    errors.url = "Enter a valid http or https URL.";
  }

  return {
    values: {
      label,
      type: type ?? "LINK",
      visibility: visibility ?? "CLIENT",
      url,
    },
    errors,
  };
}

export async function createDeliverableAction(
  clientRelationshipId: string,
  projectId: string,
  milestoneId: string | null,
  _prevState: DeliverableFormState,
  formData: FormData,
): Promise<DeliverableFormState> {
  const admin = await getAdminUser();
  const { values, errors } = parseDeliverableForm(formData);

  if (!admin) {
    return { status: "error", values, errors: {}, formError: NOT_AUTHORIZED };
  }

  if (Object.keys(errors).length > 0) {
    return { status: "error", values, errors };
  }

  try {
    const result = await createProjectDeliverable({
      clientRelationshipId,
      projectId,
      milestoneId: milestoneId || null,
      label: values.label,
      url: values.url || null,
      type: values.type,
      visibility: values.visibility,
    });
    if (result.status !== "saved") {
      return {
        status: "error",
        values,
        errors: {},
        formError:
          result.status === "project-missing"
            ? "That project no longer exists."
            : "That milestone no longer exists.",
      };
    }
  } catch (error: unknown) {
    console.error("Failed to create deliverable", error);
    return { status: "error", values, errors: {}, formError: SAVE_ERROR };
  }

  revalidatePath(deliverablesPath(clientRelationshipId, projectId));
  redirect(deliverablesPath(clientRelationshipId, projectId));
}
