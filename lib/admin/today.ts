import { STEP_SOURCE_SELECT, deriveSteps, sumAmounts } from "@/lib/admin/steps";
import type { ClientStep, YourStep } from "@/lib/admin/steps";
import { getStripeConnection } from "@/lib/billing/stripe-status";
import type { StripeConnection } from "@/lib/billing/stripe-status";
import { businessMonthStart, businessToday } from "@/lib/dates/calendar";
import { prisma } from "@/lib/db/client";
import type { ClientRelationshipLifecycle } from "@/lib/generated/prisma/enums";
import { getSignalsSnapshot } from "@/lib/integrations/events";
import type { SignalsSnapshot } from "@/lib/integrations/events";

/** The pipeline stages Today shows (Archived is left out on purpose). */
export const PIPELINE_STAGES: ClientRelationshipLifecycle[] = [
  "LEAD",
  "DISCOVERY",
  "PROPOSAL",
  "CONTRACTED",
  "AWAITING_PAYMENT",
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
];

const DAY_MS = 24 * 60 * 60 * 1000;

export interface TodayData {
  waitingOnYou: YourStep[];
  waitingOnClients: ClientStep[];
  pipeline: { lifecycle: ClientRelationshipLifecycle; count: number }[];
  money: {
    outstanding: string | null;
    paidThisMonth: string | null;
    pastDueSubscriptions: number;
    /** The one relationship holding every past-due subscription, if so. */
    pastDueRelationshipId: string | null;
  };
  dueThisWeek: {
    id: string;
    title: string;
    targetDate: Date;
    projectId: string;
    relationshipId: string;
    relationshipName: string;
  }[];
  signals: SignalsSnapshot;
  stripe: StripeConnection;
}

/** Read-only data for admin Today (A01). */
export async function getTodayData(now: Date = new Date()): Promise<TodayData> {
  // "This month" and "today" are New York days, whatever zone the host runs in.
  const monthStart = businessMonthStart(now);
  // Target dates are date-only values stored at UTC midnight.
  const today = businessToday(now);
  // Seven days starting today: the end is exclusive.
  const weekEnd = new Date(today.getTime() + 7 * DAY_MS);

  const [relationships, lifecycleGroups, attached, paid, pastDue, due, signals, stripe] =
    await Promise.all([
      prisma.clientRelationship.findMany({
        where: { lifecycle: { not: "ARCHIVED" } },
        select: STEP_SOURCE_SELECT,
      }),
      prisma.clientRelationship.groupBy({ by: ["lifecycle"], _count: { _all: true } }),
      prisma.paymentGate.findMany({
        where: { status: "ATTACHED" },
        select: { amount: true, currency: true },
      }),
      prisma.paymentGate.findMany({
        where: { status: "PAID", paidAt: { gte: monthStart } },
        select: { amount: true, currency: true },
      }),
      prisma.subscriptionReference.findMany({
        where: { status: "PAST_DUE" },
        select: { clientRelationshipId: true },
      }),
      prisma.milestone.findMany({
        where: {
          targetDate: { gte: today, lt: weekEnd },
          status: { notIn: ["APPROVED", "COMPLETE"] },
          clientRelationship: { lifecycle: { not: "ARCHIVED" } },
        },
        orderBy: { targetDate: "asc" },
        select: {
          id: true,
          title: true,
          targetDate: true,
          projectId: true,
          clientRelationshipId: true,
          clientRelationship: { select: { name: true } },
        },
      }),
      getSignalsSnapshot(),
      getStripeConnection(),
    ]);

  const steps = relationships.flatMap((rel) => deriveSteps(rel, now));
  const waitingOnYou = steps.filter((s): s is YourStep => s.on === "you");
  const waitingOnClients = steps
    .filter((s): s is ClientStep => s.on === "client")
    .sort((a, b) => a.since.getTime() - b.since.getTime());

  const counts = new Map(lifecycleGroups.map((g) => [g.lifecycle, g._count._all]));
  const pastDueRelationships = new Set(pastDue.map((s) => s.clientRelationshipId));

  return {
    waitingOnYou,
    waitingOnClients,
    pipeline: PIPELINE_STAGES.map((lifecycle) => ({ lifecycle, count: counts.get(lifecycle) ?? 0 })),
    money: {
      outstanding: sumAmounts(attached),
      paidThisMonth: sumAmounts(paid),
      pastDueSubscriptions: pastDue.length,
      pastDueRelationshipId: pastDueRelationships.size === 1 ? [...pastDueRelationships][0] : null,
    },
    dueThisWeek: due.flatMap((m) =>
      m.targetDate
        ? [
            {
              id: m.id,
              title: m.title,
              targetDate: m.targetDate,
              projectId: m.projectId,
              relationshipId: m.clientRelationshipId,
              relationshipName: m.clientRelationship.name,
            },
          ]
        : [],
    ),
    signals,
    stripe,
  };
}
