import type {
  DeliverableType,
  DeliverableVisibility,
  MilestoneStatus,
} from "@/lib/generated/prisma/enums";
import {
  DeliverableType as Type,
  DeliverableVisibility as Visibility,
  MilestoneStatus as Status,
} from "@/lib/generated/prisma/enums";

export type { MilestoneStatus };

export const MILESTONE_STATUS_VALUES: MilestoneStatus[] = Object.values(Status);

export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  BLOCKED: "Blocked",
  READY_FOR_REVIEW: "Ready for review",
  APPROVED: "Approved",
  COMPLETE: "Complete",
};

export const MILESTONE_STATUS_TONE: Record<
  MilestoneStatus,
  "signal" | "success" | "muted" | "accent" | "neutral"
> = {
  PLANNED: "neutral",
  IN_PROGRESS: "signal",
  BLOCKED: "muted",
  READY_FOR_REVIEW: "accent",
  APPROVED: "success",
  COMPLETE: "success",
};

export interface MilestoneFormValues {
  title: string;
  status: MilestoneStatus;
  targetDate: string;
  approvalRequired: boolean;
  clientFacingUpdate: string;
  paymentDependencyId: string;
}

export type MilestoneFieldName = keyof MilestoneFormValues;

export interface MilestoneFormState {
  status: "idle" | "error";
  values: MilestoneFormValues;
  errors: Partial<Record<MilestoneFieldName, string>>;
  formError?: string;
}

export const EMPTY_MILESTONE_FORM_VALUES: MilestoneFormValues = {
  title: "",
  status: "PLANNED",
  targetDate: "",
  approvalRequired: false,
  clientFacingUpdate: "",
  paymentDependencyId: "",
} as const;

/** Result of "Delete milestone" (A12). Success redirects, so only errors land here. */
export interface DeleteMilestoneState {
  error?: string;
}

export type { DeliverableType, DeliverableVisibility };

/** In the order the A14 selects list them. */
export const DELIVERABLE_TYPE_VALUES: DeliverableType[] = Object.values(Type);
export const DELIVERABLE_VISIBILITY_VALUES: DeliverableVisibility[] =
  Object.values(Visibility);

export interface DeliverableFormValues {
  label: string;
  type: DeliverableType;
  visibility: DeliverableVisibility;
  url: string;
}

export type DeliverableFieldName = keyof DeliverableFormValues;

export interface DeliverableFormState {
  status: "idle" | "error";
  values: DeliverableFormValues;
  errors: Partial<Record<DeliverableFieldName, string>>;
  formError?: string;
}

export const EMPTY_DELIVERABLE_FORM_VALUES: DeliverableFormValues = {
  label: "",
  type: "LINK",
  visibility: "CLIENT",
  url: "",
} as const;
