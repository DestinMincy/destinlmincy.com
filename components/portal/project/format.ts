import { APPLICATION_SITE_TYPE_LABELS } from "@/lib/client-work/types";
import { formatCalendarDate } from "@/lib/dates/calendar";
import type { ApplicationSiteType } from "@/lib/generated/prisma/enums";

/**
 * Formatting and milestone-state helpers shared by the portal overview (P01)
 * and project pages (P03, P04). Date-only values (target, start and due
 * dates) go through `formatCalendarDate`, so they never shift with the
 * server's time zone; `formatShortDate` is for timestamps only.
 */

export { formatCalendarDate };

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

/** "Nov 13" for a timestamp (approved, created), in the server's zone. */
export function formatShortDate(date: Date): string {
  return shortDate.format(date);
}

/** "$2,400.00" */
export function formatMoney(amount: string | null, currency: string): string | null {
  if (amount === null) return null;
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
    }).format(value);
  } catch {
    return value.toFixed(2);
  }
}

export function siteTypeLabel(type: string | null): string | null {
  if (!type) return null;
  return APPLICATION_SITE_TYPE_LABELS[type as ApplicationSiteType] ?? null;
}

const DONE = new Set(["APPROVED", "COMPLETE"]);

/** A milestone counts as approved once it is APPROVED or COMPLETE. */
export function isMilestoneDone(status: string): boolean {
  return DONE.has(status);
}

/** Ready for review and waiting on the client's decision. */
export function isClientReview(m: { status: string; approvalRequired: boolean }): boolean {
  return m.status === "READY_FOR_REVIEW" && m.approvalRequired;
}

export type HexTone = "green" | "gold" | "todo";

export function milestoneHexTone(m: {
  status: string;
  approvalRequired: boolean;
}): HexTone {
  if (isMilestoneDone(m.status)) return "green";
  if (isClientReview(m)) return "gold";
  return "todo";
}

export interface TrackMilestone {
  id: string;
  title: string;
  status: string;
  approvalRequired: boolean;
  targetDate: Date | null;
  approvedAt: Date | null;
}

/**
 * The caption under a milestone on the hex track: "Approved Oct 2",
 * "Your review", "In progress", "Target Dec 6".
 */
export function trackCaption(m: TrackMilestone): { text: string; strong: boolean } {
  if (m.status === "APPROVED") {
    return {
      text: m.approvedAt ? `Approved ${formatShortDate(m.approvedAt)}` : "Approved",
      strong: false,
    };
  }
  if (m.status === "COMPLETE") return { text: "Complete", strong: false };
  if (isClientReview(m)) return { text: "Your review", strong: true };
  if (m.status === "READY_FOR_REVIEW") return { text: "Ready for review", strong: true };
  if (m.status === "IN_PROGRESS") return { text: "In progress", strong: true };
  if (m.status === "BLOCKED") return { text: "Blocked", strong: true };
  if (m.targetDate) return { text: `Target ${formatCalendarDate(m.targetDate)}`, strong: false };
  return { text: "Planned", strong: false };
}

export function countApproved(milestones: { status: string }[]): number {
  return milestones.filter((m) => isMilestoneDone(m.status)).length;
}
