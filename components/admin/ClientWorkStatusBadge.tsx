import type {
  ApplicationSiteStatus,
  ProjectStatus,
} from "@/lib/client-work/types";
import {
  APPLICATION_SITE_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
} from "@/lib/client-work/types";

type PillTone = "neutral" | "blue" | "gold" | "ok" | "bad" | "outline";

/** Pill tone per project status (boards A08, A10, A24). */
const PROJECT_PILL: Record<ProjectStatus, PillTone> = {
  PLANNED: "neutral",
  IN_PROGRESS: "blue",
  PAUSED: "outline",
  COMPLETED: "ok",
  ARCHIVED: "outline",
};

export function ApplicationSiteStatusBadge({
  status,
}: {
  status: ApplicationSiteStatus;
}) {
  const tone: PillTone = status === "ACTIVE" ? "ok" : "outline";
  return (
    <span className={`pill pill--${tone}`}>
      {APPLICATION_SITE_STATUS_LABELS[status]}
    </span>
  );
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return (
    <span className={`pill pill--${PROJECT_PILL[status]}`}>
      {PROJECT_STATUS_LABELS[status]}
    </span>
  );
}
