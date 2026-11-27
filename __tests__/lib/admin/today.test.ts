import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

const clientRelationship = prismaModel("findMany", "groupBy");
const paymentGate = prismaModel("groupBy");
const subscriptionReference = prismaModel("findMany");
const milestone = prismaModel("findMany");
const models = [clientRelationship, paymentGate, subscriptionReference, milestone];

neutraliseServerOnly();
mock.module("@/lib/db/client", {
  namedExports: { prisma: { clientRelationship, paymentGate, subscriptionReference, milestone } },
});
mock.module("@/lib/integrations/events", {
  namedExports: {
    getSignalsSnapshot: async () => ({ lastDocuSignEventAt: null, unresolvedArchiveFailures: [] }),
  },
});
mock.module("@/lib/billing/stripe-status", {
  namedExports: { getStripeConnection: async () => ({ state: "connected" }) },
});

let getTodayData: typeof import("@/lib/admin/today").getTodayData;

before(async () => {
  ({ getTodayData } = await import("@/lib/admin/today"));
});

beforeEach(() => {
  resetModels(...models);
  for (const model of models) {
    for (const op of Object.values(model)) op.mock.mockImplementation(async () => []);
  }
});

test("money totals are summed per currency by the database", async () => {
  paymentGate.groupBy.mock.mockImplementation(async (args) => {
    const { where } = args as { where: { status: string } };
    return where.status === "ATTACHED"
      ? [
          // What Prisma returns for 0.10 + 0.20: an exact decimal, not 0.30000000000000004.
          { currency: "EUR", _sum: { amount: { toString: () => "0.30" } } },
          { currency: "USD", _sum: { amount: { toString: () => "1500.00" } } },
          { currency: "XXX", _sum: { amount: null } },
        ]
      : [];
  });

  const now = new Date("2026-11-14T02:00:00Z");
  const { money } = await getTodayData(now);
  assert.equal(money.outstanding, "€0.30 + $1,500.00");
  assert.equal(money.paidThisMonth, null);

  const outstanding = argsOf(paymentGate.groupBy, 0);
  assert.deepEqual(outstanding.by, ["currency"]);
  assert.deepEqual(outstanding._sum, { amount: true });
  assert.deepEqual(outstanding.where, { status: "ATTACHED" });
  // Paid since midnight on Nov 1 in New York (still daylight time: 04:00 UTC).
  assert.deepEqual(argsOf(paymentGate.groupBy, 1).where, {
    status: "PAID",
    paidAt: { gte: new Date("2026-11-01T04:00:00.000Z") },
  });
});

test("'due this week' is seven New York days starting today, end exclusive", async () => {
  // 9 p.m. Eastern on Nov 13 (02:00 UTC Nov 14): today is still Nov 13.
  await getTodayData(new Date("2026-11-14T02:00:00Z"));
  const { where } = argsOf(milestone.findMany);
  assert.deepEqual(where.targetDate, {
    gte: new Date("2026-11-13T00:00:00.000Z"),
    lt: new Date("2026-11-20T00:00:00.000Z"),
  });
});
