import type {
  ClientRelationshipLifecycle,
  ClientUserStatus,
} from "@/lib/generated/prisma/enums";
import { ClientRelationshipLifecycle as Lifecycle } from "@/lib/generated/prisma/enums";

export type { ClientRelationshipLifecycle, ClientUserStatus };

/** Lifecycle values in the order they naturally progress. */
export const LIFECYCLE_VALUES: ClientRelationshipLifecycle[] = Object.values(Lifecycle);

/** Human-readable labels for each lifecycle state, used in badges and selects. */
export const LIFECYCLE_LABELS: Record<ClientRelationshipLifecycle, string> = {
  LEAD: "Lead",
  DISCOVERY: "Discovery",
  PROPOSAL: "Proposal",
  CONTRACTED: "Contracted",
  AWAITING_PAYMENT: "Awaiting payment",
  ACTIVE: "Active",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  ARCHIVED: "Archived",
};

export interface RelationshipFormValues {
  name: string;
  legalName: string;
  primaryContactName: string;
  primaryContactEmail: string;
  primaryContactPhone: string;
  summary: string;
  lifecycle: ClientRelationshipLifecycle;
}

export const EMPTY_RELATIONSHIP_FORM_VALUES: RelationshipFormValues = {
  name: "",
  legalName: "",
  primaryContactName: "",
  primaryContactEmail: "",
  primaryContactPhone: "",
  summary: "",
  lifecycle: "LEAD",
} as const;

export type RelationshipFieldName = keyof RelationshipFormValues;

export interface RelationshipFormState {
  status: "idle" | "error";
  values: RelationshipFormValues;
  errors: Partial<Record<RelationshipFieldName, string>>;
  formError?: string;
}

export interface AttachClientUserFormState {
  status: "idle" | "error";
  email: string;
  errors: {
    email?: string;
  };
  formError?: string;
}

/** Minimal state for single-purpose actions (lifecycle update, removal). */
export interface SimpleActionState {
  status: "idle" | "error";
  lifecycle?: ClientRelationshipLifecycle;
  error?: string;
}
