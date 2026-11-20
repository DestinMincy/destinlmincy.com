import type { MilestoneStatus } from "@/lib/generated/prisma/enums";
import { MILESTONE_STATUS_LABELS } from "@/lib/milestones/types";

/**
 * The portal reuses the shared status labels but keeps its own tone mapping:
 * client-facing emphasis differs from the admin table's. READY_FOR_REVIEW
 * shares the "signal" tone with BLOCKED because both mean the milestone is
 * waiting on someone; the label text is what tells them apart.
 */
const MILESTONE_STATUS_TONE: Record<MilestoneStatus, string> = {
  PLANNED: "neutral",
  IN_PROGRESS: "accent",
  BLOCKED: "signal",
  READY_FOR_REVIEW: "signal",
  APPROVED: "success",
  COMPLETE: "success",
};

export function MilestoneStatusBadge({ status }: { status: MilestoneStatus }) {
  const tone = MILESTONE_STATUS_TONE[status];
  return (
    <span className={`status-mark status-mark--${tone}`}>
      {MILESTONE_STATUS_LABELS[status]}
    </span>
  );
}
