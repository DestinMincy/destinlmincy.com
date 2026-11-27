import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";
import {
  prismaModel,
  resetModels,
} from "@/__tests__/helpers/prisma-mock";

const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();

const subscriptionReference = prismaModel("create", "updateMany");
const clientRelationship = prismaModel("findUnique");

const queueNotification = mock.fn<(what: string, send: () => Promise<unknown>) => void>();
const deleteAwaitingSubscription = mock.fn<(...args: unknown[]) => Promise<{ status: string }>>();

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
// The Stripe module and emails are covered by their own tests.
mockPackage("@/lib/billing/subscriptions", {
  getStripe: () => null,
  deleteAwaitingSubscription,
  setCancelAtPeriodEnd: async () => ({ status: "synced", recordId: "sub-1" }),
  syncSubscriptionRecord: async () => ({ status: "synced", recordId: "sub-1" }),
});
mockPackage("@/lib/notifications/dispatch", { queueNotification });
mockPackage("@/lib/notifications/events", { notifySubscriptionReady: async () => ({ status: "skipped" }) });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", {
  namedExports: { prisma: { subscriptionReference, clientRelationship } },
});

type Actions = typeof import(
  "@/app/admin/relationships/[id]/subscriptions/actions"
);

let createSubscriptionAction: Actions["createSubscriptionAction"];
let updateSubscriptionAction: Actions["updateSubscriptionAction"];
let deleteSubscriptionAction: Actions["deleteSubscriptionAction"];

const IDLE_STATE = { status: "idle" as const, errors: {} };
const REL_ID = "rel-1";
const SUB_ID = "sub-1";

function makeForm(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

before(async () => {
  ({ createSubscriptionAction, updateSubscriptionAction, deleteSubscriptionAction } = await import(
    "@/app/admin/relationships/[id]/subscriptions/actions"
  ));
});

beforeEach(() => {
  resetModels(subscriptionReference, clientRelationship);
  revalidatePath.mock.resetCalls();
  redirect.mock.resetCalls();
  queueNotification.mock.resetCalls();
  getAdminUser.mock.resetCalls();

  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  subscriptionReference.create.mock.mockImplementation(async () => ({ id: SUB_ID }));
  subscriptionReference.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ id: REL_ID }));
  redirect.mock.mockImplementation((_url: string) => {
    throw new Error("REDIRECT");
  });
});

// ─── createSubscriptionAction ──────────────────────────────────────────────

test("create: returns not-authorized when getAdminUser returns null", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const result = await createSubscriptionAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ serviceType: "HOSTING", status: "ACTIVE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.formError?.includes("Not authorized"));
  assert.equal(subscriptionReference.create.mock.calls.length, 0);
});

test("create: returns error for invalid serviceType", async () => {
  const result = await createSubscriptionAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ serviceType: "INVALID", status: "ACTIVE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.serviceType);
  assert.equal(subscriptionReference.create.mock.calls.length, 0);
});

test("create: returns error for empty serviceType", async () => {
  const result = await createSubscriptionAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ serviceType: "", status: "ACTIVE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.serviceType);
});

const BILLED = { serviceType: "HOSTING", amount: "45", billingInterval: "MONTH" };

test("create: returns an error for a missing or invalid amount", async () => {
  for (const amount of ["", "0", "-4", "4.555", "forty"]) {
    const result = await createSubscriptionAction(
      REL_ID,
      IDLE_STATE,
      makeForm({ ...BILLED, amount }),
    );
    assert.equal(result.status, "error", amount);
    assert.ok(result.errors.amount, amount);
  }
  assert.equal(subscriptionReference.create.mock.calls.length, 0);
});

test("create: returns an error for an interval other than monthly or yearly", async () => {
  const result = await createSubscriptionAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ ...BILLED, billingInterval: "WEEK" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.billingInterval);
  assert.equal(subscriptionReference.create.mock.calls.length, 0);
});

test("create: saves Awaiting payment with the amount in cents and emails the client", async () => {
  await assert.rejects(
    () =>
      createSubscriptionAction(
        REL_ID,
        IDLE_STATE,
        makeForm({ ...BILLED, amount: "$1,200.50", billingInterval: "YEAR", description: " Care plan " }),
      ),
    /REDIRECT/,
  );
  assert.equal(subscriptionReference.create.mock.calls.length, 1);
  const args = subscriptionReference.create.mock.calls[0].arguments[0] as {
    data: Record<string, unknown>;
  };
  assert.equal(args.data.serviceType, "HOSTING");
  assert.equal(args.data.status, "AWAITING_PAYMENT");
  assert.equal(args.data.amountCents, 120050);
  assert.equal(args.data.currency, "USD");
  assert.equal(args.data.billingInterval, "YEAR");
  assert.equal(args.data.description, "Care plan");
  assert.equal(args.data.clientRelationshipId, REL_ID);
  assert.equal(queueNotification.mock.calls.length, 1);
});

test("create: ignores any status the form sends; Stripe decides it", async () => {
  await assert.rejects(
    () =>
      createSubscriptionAction(REL_ID, IDLE_STATE, makeForm({ ...BILLED, status: "ACTIVE" })),
    /REDIRECT/,
  );
  const args = subscriptionReference.create.mock.calls[0].arguments[0] as {
    data: Record<string, unknown>;
  };
  assert.equal(args.data.status, "AWAITING_PAYMENT");
});

test("create: returns formError when relationship no longer exists", async () => {
  clientRelationship.findUnique.mock.mockImplementation(async () => null);
  const result = await createSubscriptionAction(REL_ID, IDLE_STATE, makeForm(BILLED));
  assert.equal(result.status, "error");
  assert.ok(result.formError?.includes("relationship"));
  assert.equal(subscriptionReference.create.mock.calls.length, 0);
});

test("create: returns formError when prisma throws", async () => {
  subscriptionReference.create.mock.mockImplementation(async () => {
    throw new Error("DB error");
  });
  const result = await createSubscriptionAction(REL_ID, IDLE_STATE, makeForm(BILLED));
  assert.equal(result.status, "error");
  assert.ok(result.formError);
  assert.equal(redirect.mock.calls.length, 0);
  assert.equal(queueNotification.mock.calls.length, 0);
});

// ─── updateSubscriptionAction ──────────────────────────────────────────────

test("update: returns not-authorized when getAdminUser returns null", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const result = await updateSubscriptionAction(
    REL_ID,
    SUB_ID,
    IDLE_STATE,
    makeForm({ status: "ACTIVE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.formError?.includes("Not authorized"));
  assert.equal(subscriptionReference.updateMany.mock.calls.length, 0);
});

test("update: returns error for invalid status enum value", async () => {
  const result = await updateSubscriptionAction(
    REL_ID,
    SUB_ID,
    IDLE_STATE,
    makeForm({ status: "TOTALLY_FAKE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.status);
  assert.equal(subscriptionReference.updateMany.mock.calls.length, 0);
});

test("update: returns error for unparseable date", async () => {
  const result = await updateSubscriptionAction(
    REL_ID,
    SUB_ID,
    IDLE_STATE,
    makeForm({ status: "ACTIVE", currentPeriodEndsAt: "banana" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.currentPeriodEndsAt);
});

test("update: refuses a Stripe-billed or missing subscription (count 0)", async () => {
  subscriptionReference.updateMany.mock.mockImplementation(async () => ({
    count: 0,
  }));
  const result = await updateSubscriptionAction(
    REL_ID,
    SUB_ID,
    IDLE_STATE,
    makeForm({ status: "ACTIVE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.formError?.includes("Stripe"));
  const args = subscriptionReference.updateMany.mock.calls[0].arguments[0] as {
    where: Record<string, unknown>;
  };
  // Only legacy records (no amount) can be edited by hand.
  assert.equal(args.where.amountCents, null);
});

test("update: Awaiting payment cannot be set by hand", async () => {
  const result = await updateSubscriptionAction(
    REL_ID,
    SUB_ID,
    IDLE_STATE,
    makeForm({ status: "AWAITING_PAYMENT" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.status);
  assert.equal(subscriptionReference.updateMany.mock.calls.length, 0);
});

test("update: succeeds with ACTIVE status and redirects", async () => {
  await assert.rejects(
    () =>
      updateSubscriptionAction(
        REL_ID,
        SUB_ID,
        IDLE_STATE,
        makeForm({ status: "ACTIVE" }),
      ),
    /REDIRECT/,
  );
  assert.equal(subscriptionReference.updateMany.mock.calls.length, 1);
  const args = subscriptionReference.updateMany.mock.calls[0].arguments[0] as {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  };
  assert.equal(args.where.id, SUB_ID);
  assert.equal(args.where.clientRelationshipId, REL_ID);
  assert.equal(args.data.status, "ACTIVE");
});

test("update: returns formError when prisma throws", async () => {
  subscriptionReference.updateMany.mock.mockImplementation(async () => {
    throw new Error("DB error");
  });
  const result = await updateSubscriptionAction(
    REL_ID,
    SUB_ID,
    IDLE_STATE,
    makeForm({ status: "ACTIVE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.formError);
  assert.equal(redirect.mock.calls.length, 0);
});

// ─── deleteSubscriptionAction ──────────────────────────────────────────────

test("delete: one library call decides, and each outcome keeps its message", async () => {
  const outcomes: [string, "done" | "error", RegExp][] = [
    ["deleted", "done", /Deleted/],
    ["not-awaiting", "error", /Billing has started/],
    ["billing-started", "error", /just set up payment/],
    ["not-found", "error", /no longer exists/],
  ];
  for (const [status, expected, text] of outcomes) {
    deleteAwaitingSubscription.mock.resetCalls();
    deleteAwaitingSubscription.mock.mockImplementation(async () => ({ status }));
    const result = await deleteSubscriptionAction(REL_ID, SUB_ID, { status: "idle" });
    assert.equal(result.status, expected, status);
    assert.match(result.message ?? "", text);
    assert.deepEqual(deleteAwaitingSubscription.mock.calls[0]!.arguments.slice(1), [REL_ID, SUB_ID]);
  }
});

test("delete: a Stripe failure (an expire that did not go through) deletes nothing and says so", async () => {
  deleteAwaitingSubscription.mock.mockImplementation(async () => {
    throw new Error("expire failed");
  });
  const result = await deleteSubscriptionAction(REL_ID, SUB_ID, { status: "idle" });
  assert.equal(result.status, "error");
  assert.match(result.message ?? "", /Stripe/);
});

test("delete: refuses non-admins before anything is read", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  deleteAwaitingSubscription.mock.resetCalls();
  const result = await deleteSubscriptionAction(REL_ID, SUB_ID, { status: "idle" });
  assert.equal(result.status, "error");
  assert.equal(deleteAwaitingSubscription.mock.callCount(), 0);
});
