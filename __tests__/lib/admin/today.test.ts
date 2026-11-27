import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

const clientRelationship = prismaModel("findMany", "groupBy");
const paymentGate = prismaModel("findMany", "groupBy");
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

test("'due this week' is seven New York days starting today, end exclusive", async () => {
  // 9 p.m. Eastern on Nov 13 (02:00 UTC Nov 14): today is still Nov 13.
  await getTodayData(new Date("2026-11-14T02:00:00Z"));
  const { where } = argsOf(milestone.findMany);
  assert.deepEqual(where.targetDate, {
    gte: new Date("2026-11-13T00:00:00.000Z"),
    lt: new Date("2026-11-20T00:00:00.000Z"),
  });
});
