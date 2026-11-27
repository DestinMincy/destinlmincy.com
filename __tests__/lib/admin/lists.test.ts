import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

const paymentGate = prismaModel("findMany", "groupBy");
const subscriptionReference = prismaModel("findMany");

neutraliseServerOnly();
mock.module("@/lib/db/client", { namedExports: { prisma: { paymentGate, subscriptionReference } } });

type Lists = typeof import("@/lib/admin/lists");
let lists: Lists;

before(async () => {
  lists = await import("@/lib/admin/lists");
});

beforeEach(() => {
  resetModels(paymentGate, subscriptionReference);
  paymentGate.groupBy.mock.mockImplementation(async () => []);
});

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const relationship = { id: "rel-1", name: "Copper & Ink" };

function gate(over: Record<string, unknown>) {
  return {
    id: "g",
    label: "Deposit",
    status: "ATTACHED",
    amount: { toString: () => "100.00" },
    currency: "USD",
    dueDate: null,
    stripeUrl: null,
    lastReminderAt: null,
    clientRelationship: relationship,
    ...over,
  };
}

test("listAllPayments keeps every unpaid payment and recently settled ones, overdue first", async () => {
  paymentGate.findMany.mock.mockImplementation(async () => [
    gate({ id: "paid", status: "PAID" }),
    gate({ id: "open", dueDate: day("2026-11-20") }),
    gate({ id: "late", status: "PENDING", dueDate: day("2026-11-12") }),
  ]);
  // 9 p.m. Eastern on Nov 13.
  const now = new Date("2026-11-14T02:00:00Z");
  const { rows } = await lists.listAllPayments(now);

  assert.deepEqual(argsOf(paymentGate.findMany).where, {
    OR: [
      { status: { in: ["PENDING", "ATTACHED"] } },
      { updatedAt: { gte: new Date("2026-08-16T02:00:00Z") } },
    ],
  });
  assert.deepEqual(
    rows.map((r) => [r.id, r.overdue]),
    [
      ["late", true],
      ["open", false],
      ["paid", false],
    ],
  );
  assert.deepEqual(rows[0].relationship, relationship);
  assert.ok(!("clientRelationship" in rows[0]));
});

test("listAllPayments totals come from the database, over every gate", async () => {
  paymentGate.findMany.mock.mockImplementation(async () => []);
  paymentGate.groupBy.mock.mockImplementation(async (args) => {
    const { where } = args as { where: { dueDate?: unknown } };
    return where.dueDate ? [{ currency: "USD", _sum: { amount: { toString: () => "250.10" } } }] : [];
  });
  const now = new Date("2026-11-14T02:00:00Z");
  const { totals } = await lists.listAllPayments(now);

  assert.deepEqual(totals, { outstanding: null, overdue: "$250.10", paidThisMonth: null });
  assert.deepEqual(
    [0, 1, 2].map((call) => argsOf(paymentGate.groupBy, call).where),
    [
      { status: "ATTACHED" },
      // Unpaid, and the due day (a UTC-midnight date) is before today in New York (Nov 13).
      { status: { in: ["PENDING", "ATTACHED"] }, dueDate: { lt: day("2026-11-13") } },
      // Midnight on Nov 1 in New York (still daylight time: 04:00 UTC).
      { status: "PAID", paidAt: { gte: new Date("2026-11-01T04:00:00.000Z") } },
    ],
  );
});

test("listAllSubscriptions keeps the row shape, past due first", async () => {
  const sub = {
    serviceType: "HOSTING",
    currentPeriodEndsAt: null,
    amountCents: 4900,
    currency: "usd",
    billingInterval: "MONTH",
    cancelAtPeriodEnd: false,
    clientRelationship: { ...relationship, primaryContactEmail: "sam@example.com" },
  };
  subscriptionReference.findMany.mock.mockImplementation(async () => [
    { ...sub, id: "active", status: "ACTIVE" },
    { ...sub, id: "late", status: "PAST_DUE" },
  ]);
  const rows = await lists.listAllSubscriptions();
  assert.deepEqual(rows.map((r) => r.id), ["late", "active"]);
  assert.equal(rows[0].relationship.primaryContactEmail, "sam@example.com");
  assert.ok(!("clientRelationship" in rows[0]));
});
