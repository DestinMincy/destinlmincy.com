import { isClientReview } from "@/components/portal/project/format";
import {
  BUSINESS_TIME_ZONE,
  businessDayKey,
  businessToday,
  calendarDateKey,
  formatInstantDay,
} from "@/lib/dates/calendar";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";
import type { PortalOverview, PortalProjectSummary } from "@/lib/portal/queries";

/**
 * Pure derivations for the portal overview (P01, P02). Everything here is
 * built from stored rows and their real timestamps; nothing is invented.
 */

/** When a milestone was put up for review; older rows fall back to updatedAt. */
function readySince(m: { readyForReviewAt: Date | null; updatedAt: Date }): Date {
  return m.readyForReviewAt ?? m.updatedAt;
}

export type Move =
  | {
      kind: "review";
      milestoneId: string;
      title: string;
      projectId: string;
      projectName: string;
      /** The milestone's stored number in its project. */
      number: number;
      readySince: Date;
    }
  | {
      kind: "pay";
      gateId: string;
      label: string;
      amount: string | null;
      dueDate: Date | null;
      payUrl: string;
    };

/**
 * What the client can act on right now: milestones waiting on their approval,
 * then invoices with a Stripe link attached.
 */
export function buildMoves(overview: PortalOverview): Move[] {
  const moves: Move[] = [];
  for (const project of overview.projects) {
    project.milestones.forEach((m) => {
      if (!isClientReview(m)) return;
      moves.push({
        kind: "review",
        milestoneId: m.id,
        title: m.title,
        projectId: project.id,
        projectName: project.name,
        number: m.number,
        readySince: readySince(m),
      });
    });
  }
  for (const gate of overview.gates) {
    if (gate.status !== "ATTACHED" || !gate.payUrl) continue;
    moves.push({
      kind: "pay",
      gateId: gate.id,
      label: gate.label,
      amount: formatPaymentGateAmount(gate.amount, gate.currency),
      dueDate: gate.dueDate,
      payUrl: gate.payUrl,
    });
  }
  return moves;
}

const businessHour = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  hourCycle: "h23",
  timeZone: BUSINESS_TIME_ZONE,
});

/** The greeting for the time of day in the business zone, not the server's. */
export function greeting(now: Date): string {
  const hour = Number(businessHour.format(now));
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const COUNT_WORDS = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** "Two things need you. Everything else is on track." */
export function movesSummary(count: number): string {
  if (count === 0) return "Nothing needs you right now.";
  const word = COUNT_WORDS[count] ?? String(count);
  return count === 1
    ? `${word} thing needs you. Everything else is on track.`
    : `${word} things need you. Everything else is on track.`;
}

const FINISHED_PROJECT = new Set(["COMPLETED", "ARCHIVED"]);

/** Projects still under way, shown with their hex track. */
export function activeProjects(overview: PortalOverview): PortalProjectSummary[] {
  return overview.projects.filter((p) => !FINISHED_PROJECT.has(p.status));
}

/** The milestone Destin is working on now, for the caught-up card. */
export function milestoneInProgress(projects: PortalProjectSummary[]): string | null {
  for (const project of projects) {
    const m = project.milestones.find((x) => x.status === "IN_PROGRESS");
    if (m) return m.title;
  }
  return null;
}

export interface ActivityItem {
  id: string;
  at: Date;
  text: string;
}

/**
 * Recent activity, newest first: milestones marked ready for review,
 * invoices sent, payments received, milestone approvals and signed contracts.
 */
export function buildActivity(
  overview: PortalOverview,
  clerkUserId: string,
  limit = 5,
): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const project of overview.projects) {
    for (const m of project.milestones) {
      if (m.status !== "READY_FOR_REVIEW") continue;
      items.push({
        id: `ready-${m.id}`,
        at: readySince(m),
        text: `Destin marked “${m.title}” ready for your review.`,
      });
    }
  }
  for (const gate of overview.gates) {
    if (gate.status === "ATTACHED") {
      items.push({ id: `sent-${gate.id}`, at: gate.createdAt, text: `${gate.label} invoice sent.` });
    } else if (gate.status === "PAID") {
      items.push({
        id: `paid-${gate.id}`,
        // Rows marked paid before paidAt existed were backfilled, so the
        // fallback only covers a PAID row written outside the app.
        at: gate.paidAt ?? gate.createdAt,
        text: `${gate.label} received. Thank you.`,
      });
    }
  }
  for (const a of overview.approvals) {
    const who = a.actorClerkUserId === clerkUserId ? "You" : a.actorName;
    items.push({
      id: `approved-${a.id}`,
      at: a.createdAt,
      text: who
        ? `${who} approved “${a.milestoneTitle}”.`
        : `“${a.milestoneTitle}” approved.`,
    });
  }
  for (const c of overview.completedContracts) {
    items.push({
      id: `signed-${c.id}`,
      at: c.completedAt,
      text: `${c.title} signed by both.`,
    });
  }
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}

/**
 * The latest thing Destin did that the client can see: a milestone marked
 * ready for review or an invoice sent.
 */
export function lastUpdateFromDestin(overview: PortalOverview): Date | null {
  let latest: Date | null = null;
  const consider = (at: Date) => {
    if (!latest || at > latest) latest = at;
  };
  for (const project of overview.projects) {
    for (const m of project.milestones) {
      if (m.status === "READY_FOR_REVIEW") consider(readySince(m));
    }
  }
  for (const gate of overview.gates) {
    if (gate.status === "ATTACHED") consider(gate.createdAt);
  }
  return latest;
}

const clock = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: BUSINESS_TIME_ZONE,
});

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * "today, 2:14 p.m.", "yesterday, 9:05 a.m." or "Nov 13", all read in the
 * business zone.
 */
export function formatLastUpdate(at: Date, now: Date): string {
  const time = clock
    .format(at)
    .replace(/\s*AM$/u, " a.m.")
    .replace(/\s*PM$/u, " p.m.");
  const day = businessDayKey(at);
  if (day === businessDayKey(now)) return `today, ${time}`;
  const yesterday = calendarDateKey(new Date(businessToday(now).getTime() - DAY_MS));
  if (day === yesterday) return `yesterday, ${time}`;
  return formatInstantDay(at);
}
