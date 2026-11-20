import { formatShortDate } from "@/components/portal/project/format";
import type { MilestoneStatus } from "@/lib/generated/prisma/enums";
import { MILESTONE_STATUS_LABELS } from "@/lib/milestones/types";

/**
 * Portal milestone status pill (P04). Gold is reserved for the client's move:
 * a milestone waiting on their approval. An approved milestone carries the
 * date of the approval when one is on record.
 */
const MILESTONE_PILL: Record<MilestoneStatus, string> = {
  PLANNED: "pill--neutral",
  IN_PROGRESS: "pill--blue",
  BLOCKED: "pill--bad",
  READY_FOR_REVIEW: "pill--blue",
  APPROVED: "pill--ok",
  COMPLETE: "pill--ok",
};

export function MilestoneStatusBadge({
  status,
  approvalRequired = false,
  approvedAt = null,
}: {
  status: MilestoneStatus;
  approvalRequired?: boolean;
  approvedAt?: Date | null;
}) {
  const tone =
    status === "READY_FOR_REVIEW" && approvalRequired
      ? "pill--gold"
      : MILESTONE_PILL[status];
  const label =
    status === "APPROVED" && approvedAt
      ? `Approved ${formatShortDate(approvedAt)}`
      : MILESTONE_STATUS_LABELS[status];
  return <span className={`pill ${tone}`}>{label}</span>;
}
