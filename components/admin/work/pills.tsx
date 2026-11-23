import type {
  DeliverableType,
  DeliverableVisibility,
  MilestoneStatus,
  PaymentGateStatus,
} from "@/lib/generated/prisma/enums";
import { MILESTONE_STATUS_LABELS } from "@/lib/milestones/types";

type PillTone = "neutral" | "blue" | "gold" | "ok" | "bad" | "outline";

/** Milestone status pills (A10, A11, A13). Gold marks "ready for review". */
const MILESTONE_PILL: Record<MilestoneStatus, PillTone> = {
  PLANNED: "neutral",
  IN_PROGRESS: "blue",
  BLOCKED: "bad",
  READY_FOR_REVIEW: "gold",
  APPROVED: "ok",
  COMPLETE: "ok",
};

export function MilestoneStatusPill({ status }: { status: MilestoneStatus }) {
  return (
    <span className={`pill pill--${MILESTONE_PILL[status]}`}>
      {MILESTONE_STATUS_LABELS[status]}
    </span>
  );
}

/** Payment gate pills as the milestone tables show them (A10, A11). */
const GATE_PILL: Record<PaymentGateStatus, { tone: PillTone; label: string }> = {
  PENDING: { tone: "neutral", label: "Pending" },
  ATTACHED: { tone: "gold", label: "Invoice sent" },
  PAID: { tone: "ok", label: "Paid" },
  WAIVED: { tone: "outline", label: "Waived" },
};

export function PaymentGatePill({ status }: { status: PaymentGateStatus }) {
  const { tone, label } = GATE_PILL[status];
  return <span className={`pill pill--${tone}`}>{label}</span>;
}

export const DELIVERABLE_TYPE_LABELS: Record<DeliverableType, string> = {
  LINK: "Link",
  DOCUMENT: "Document",
  VIDEO: "Video",
  OTHER: "Other",
};

export const DELIVERABLE_VISIBILITY_LABELS: Record<DeliverableVisibility, string> = {
  CLIENT: "Client",
  ADMIN_ONLY: "Only you",
};
