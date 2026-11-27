import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";
import {
  argsOf,
  prismaModel,
  resetModels,
} from "@/__tests__/helpers/prisma-mock";
import { EMPTY_PAYMENT_GATE_FORM_VALUES } from "@/lib/payment-gates/types";

const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();

const paymentGate = prismaModel("create", "findFirst", "updateMany", "deleteMany");
const clientRelationship = prismaModel("findUnique");
const project = prismaModel("findFirst");
const contract = prismaModel("findFirst");
const milestone = prismaModel("count");
const transactionClient = { paymentGate, milestone };
const $transaction = mock.fn(
  async (run: (tx: typeof transactionClient) => Promise<unknown>, _options?: unknown) =>
    run(transactionClient),
);

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", {
  namedExports: {
    prisma: { paymentGate, clientRelationship, project, contract, milestone, $transaction },
  },
});

type Actions = typeof import("@/lib/payment-gates/actions");

let createPaymentGateAction: Actions["createPaymentGateAction"];
let updatePaymentGateAction: Actions["updatePaymentGateAction"];
let updatePaymentGateStatusAction: Actions["updatePaymentGateStatusAction"];
let deletePaymentGateAction: Actions["deletePaymentGateAction"];

const IDLE_STATE = {
  status: "idle" as const,
  values: EMPTY_PAYMENT_GATE_FORM_VALUES,
  errors: {},
};
const REL_ID = "rel-1";
const GATE_ID = "gate-1";

function makeForm(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const VALID = { label: "50% deposit", status: "PENDING", paymentType: "DEPOSIT" };

before(async () => {
  ({
    createPaymentGateAction,
    updatePaymentGateAction,
    updatePaymentGateStatusAction,
    deletePaymentGateAction,
  } = await import("@/lib/payment-gates/actions"));
});

beforeEach(() => {
  resetModels(paymentGate, clientRelationship, project, contract, milestone);
  $transaction.mock.resetCalls();
  revalidatePath.mock.resetCalls();
  redirect.mock.resetCalls();
  getAdminUser.mock.resetCalls();

  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ id: REL_ID }));
  project.findFirst.mock.mockImplementation(async () => ({ id: "proj-1" }));
  paymentGate.create.mock.mockImplementation(async () => ({ id: GATE_ID }));
  contract.findFirst.mock.mockImplementation(async () => ({ id: "contract-1" }));
  milestone.count.mock.mockImplementation(async () => 0);
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: null,
    contractId: null,
    stripeUrl: null,
    status: "PENDING",
    paidAt: null,
  }));
  paymentGate.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  paymentGate.deleteMany.mock.mockImplementation(async () => ({ count: 1 }));
  redirect.mock.mockImplementation((_url: string) => {
    throw new Error("REDIRECT");
  });
});

// ─── createPaymentGateAction ───────────────────────────────────────────────

test("create: refuses non-admins before touching the database", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const result = await createPaymentGateAction(REL_ID, IDLE_STATE, makeForm(VALID));
  assert.equal(result.status, "error");
  assert.match(result.formError ?? "", /not authorized/i);
  assert.equal(paymentGate.create.mock.calls.length, 0);
});

test("create: requires a label", async () => {
  const result = await createPaymentGateAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ ...VALID, label: "   " }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.label);
  assert.equal(paymentGate.create.mock.calls.length, 0);
});

test("create: rejects unknown status and payment type instead of defaulting", async () => {
  const result = await createPaymentGateAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ label: "x", status: "BOGUS", paymentType: "NOPE" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.status);
  assert.ok(result.errors.paymentType);
});

test("create: rejects negative, non-numeric, and over-precise amounts", async () => {
  for (const amount of ["-5", "abc", "10.999"]) {
    const result = await createPaymentGateAction(
      REL_ID,
      IDLE_STATE,
      makeForm({ ...VALID, amount }),
    );
    assert.equal(result.status, "error", amount);
    assert.ok(result.errors.amount, amount);
  }
  assert.equal(paymentGate.create.mock.calls.length, 0);
});

test("create: rejects a non-https Stripe URL and a bad currency code", async () => {
  const result = await createPaymentGateAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ ...VALID, stripeUrl: "http://evil.example/pay", currency: "dollars" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.stripeUrl);
  assert.ok(result.errors.currency);
});

test("create: a payment URL must be https on stripe.com or a subdomain of it", async () => {
  for (const stripeUrl of [
    "https://evil.example/pay",
    "https://stripe.com.evil.example/pay",
    "https://notstripe.com/pay",
    "https://evil.example/?u=.stripe.com",
    "https://buy.stripe.com@evil.example/pay",
    "http://buy.stripe.com/abc",
    "javascript:alert(1)//.stripe.com",
    "not a url",
  ]) {
    const result = await createPaymentGateAction(REL_ID, IDLE_STATE, makeForm({ ...VALID, stripeUrl }));
    assert.ok(result.errors.stripeUrl, stripeUrl);
  }
  assert.equal(paymentGate.create.mock.calls.length, 0);

  for (const stripeUrl of ["https://stripe.com/pay", "https://buy.stripe.com/abc"]) {
    await assert.rejects(
      createPaymentGateAction(REL_ID, IDLE_STATE, makeForm({ ...VALID, stripeUrl })),
      /REDIRECT/,
      stripeUrl,
    );
  }
});

test("create and update: a non-admin's form is not parsed", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const form = makeForm({ label: "", status: "BOGUS" });
  for (const result of [
    await createPaymentGateAction(REL_ID, IDLE_STATE, form),
    await updatePaymentGateAction(REL_ID, GATE_ID, IDLE_STATE, form),
  ]) {
    assert.match(result.formError ?? "", /not authorized/i);
    assert.deepEqual(result.errors, {});
    assert.deepEqual(result.values, EMPTY_PAYMENT_GATE_FORM_VALUES);
  }
});

test("create: ATTACHED status needs a Stripe URL", async () => {
  const result = await createPaymentGateAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ ...VALID, status: "ATTACHED" }),
  );
  assert.equal(result.status, "error");
  assert.match(result.errors.stripeUrl ?? "", /Stripe/);
});

test("create: rejects a project outside the relationship", async () => {
  project.findFirst.mock.mockImplementation(async () => null);
  const result = await createPaymentGateAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ ...VALID, projectId: "other-proj" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.projectId);
  const where = argsOf(project.findFirst).where;
  assert.equal(where.clientRelationshipId, REL_ID);
  assert.equal(where.id, "other-proj");
  assert.deepEqual(where.status, { not: "ARCHIVED" });
  assert.equal(paymentGate.create.mock.calls.length, 0);
});

test("create: persists normalized values and redirects to the list", async () => {
  await assert.rejects(
    createPaymentGateAction(
      REL_ID,
      IDLE_STATE,
      makeForm({
        ...VALID,
        status: "ATTACHED",
        amount: "1500",
        currency: "usd",
        dueDate: "2026-11-01",
        requiredBeforeWork: "true",
        stripeUrl: "https://invoice.stripe.com/i/abc",
        stripeId: "in_123",
        projectId: "proj-1",
      }),
    ),
    /REDIRECT/,
  );

  const data = argsOf(paymentGate.create).data;
  assert.equal(data.clientRelationshipId, REL_ID);
  assert.equal(data.label, "50% deposit");
  assert.equal(data.status, "ATTACHED");
  assert.equal(data.paymentType, "DEPOSIT");
  assert.equal(data.amount, "1500");
  assert.equal(data.currency, "USD");
  assert.equal((data.dueDate as Date).toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(data.requiredBeforeWork, true);
  assert.equal(data.stripeUrl, "https://invoice.stripe.com/i/abc");
  assert.equal(data.stripeId, "in_123");
  assert.equal(data.projectId, "proj-1");
  assert.equal(data.contractId, null);
  assert.equal(data.paidAt, null);

  const revalidated = revalidatePath.mock.calls.map((c) => c.arguments[0]);
  assert.ok(revalidated.includes(`/admin/relationships/${REL_ID}/payment-gates`));
  assert.ok(revalidated.includes(`/admin/relationships/${REL_ID}/projects/proj-1`));
  assert.ok(revalidated.includes("/portal/payments"));
});

test("create: returns formError when the relationship is gone", async () => {
  clientRelationship.findUnique.mock.mockImplementation(async () => null);
  const result = await createPaymentGateAction(REL_ID, IDLE_STATE, makeForm(VALID));
  assert.equal(result.status, "error");
  assert.match(result.formError ?? "", /no longer exists/);
});

test("create: attaches a contract from the relationship and stamps paidAt for PAID", async () => {
  await assert.rejects(
    createPaymentGateAction(
      REL_ID,
      IDLE_STATE,
      makeForm({ ...VALID, status: "PAID", contractId: "contract-1" }),
    ),
    /REDIRECT/,
  );
  const data = argsOf(paymentGate.create).data;
  assert.equal(data.contractId, "contract-1");
  assert.ok(data.paidAt instanceof Date);
  assert.deepEqual(argsOf(contract.findFirst).where, {
    id: "contract-1",
    clientRelationshipId: REL_ID,
    status: { not: "VOIDED" },
  });
});

test("create: rejects a contract outside the relationship", async () => {
  contract.findFirst.mock.mockImplementation(async () => null);
  const result = await createPaymentGateAction(
    REL_ID,
    IDLE_STATE,
    makeForm({ ...VALID, contractId: "other-contract" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.contractId);
  assert.equal(paymentGate.create.mock.calls.length, 0);
});

// ─── updatePaymentGateAction ───────────────────────────────────────────────

test("update: refuses non-admins", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const result = await updatePaymentGateAction(REL_ID, GATE_ID, IDLE_STATE, makeForm(VALID));
  assert.equal(result.status, "error");
  assert.equal(paymentGate.updateMany.mock.calls.length, 0);
});

test("update: scopes the lookup to the relationship and reports a missing gate", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => null);
  const result = await updatePaymentGateAction(REL_ID, GATE_ID, IDLE_STATE, makeForm(VALID));
  assert.equal(result.status, "error");
  assert.match(result.formError ?? "", /no longer exists/);
  assert.deepEqual(argsOf(paymentGate.findFirst).where, {
    id: GATE_ID,
    clientRelationshipId: REL_ID,
  });
  assert.equal(paymentGate.updateMany.mock.calls.length, 0);
});

test("update: keeps an archived project selectable when the gate already uses it", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: "proj-1",
    stripeUrl: null,
  }));
  await assert.rejects(
    updatePaymentGateAction(
      REL_ID,
      GATE_ID,
      IDLE_STATE,
      makeForm({ ...VALID, projectId: "proj-1" }),
    ),
    /REDIRECT/,
  );
  const where = argsOf(project.findFirst).where;
  assert.equal(where.status, undefined);
});

test("update: writes the full record scoped by relationship and clears optional fields", async () => {
  await assert.rejects(
    updatePaymentGateAction(
      REL_ID,
      GATE_ID,
      IDLE_STATE,
      makeForm({ ...VALID, status: "PAID" }),
    ),
    /REDIRECT/,
  );
  const args = argsOf(paymentGate.updateMany);
  assert.deepEqual(args.where, { id: GATE_ID, clientRelationshipId: REL_ID });
  assert.equal(args.data.status, "PAID");
  assert.equal(args.data.amount, null);
  assert.equal(args.data.stripeUrl, null);
  assert.equal(args.data.projectId, null);
  assert.equal(args.data.contractId, null);
  assert.ok(args.data.paidAt instanceof Date, "moving to PAID stamps paidAt");
});

test("update: keeps the paid date while the gate stays PAID and clears it on leaving", async () => {
  const paidAt = new Date("2026-10-04T15:00:00Z");
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: null,
    contractId: null,
    status: "PAID",
    paidAt,
  }));

  await assert.rejects(
    updatePaymentGateAction(REL_ID, GATE_ID, IDLE_STATE, makeForm({ ...VALID, status: "PAID" })),
    /REDIRECT/,
  );
  assert.equal(argsOf(paymentGate.updateMany).data.paidAt, paidAt);

  await assert.rejects(
    updatePaymentGateAction(REL_ID, GATE_ID, IDLE_STATE, makeForm({ ...VALID, status: "PENDING" })),
    /REDIRECT/,
  );
  assert.equal(argsOf(paymentGate.updateMany, 1).data.paidAt, null);
});

test("update: refuses to move a gate off the project of a milestone that depends on it", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: "proj-1",
    contractId: null,
    status: "PENDING",
    paidAt: null,
  }));
  milestone.count.mock.mockImplementation(async () => 1);

  const result = await updatePaymentGateAction(
    REL_ID,
    GATE_ID,
    IDLE_STATE,
    makeForm({ ...VALID, projectId: "proj-2" }),
  );

  assert.equal(result.status, "error");
  assert.match(result.errors.projectId ?? "", /milestone depends on this payment/);
  assert.deepEqual(argsOf(milestone.count).where, {
    clientRelationshipId: REL_ID,
    paymentDependencyId: GATE_ID,
    projectId: { not: "proj-2" },
  });
  assert.equal(paymentGate.updateMany.mock.calls.length, 0);
  assert.deepEqual($transaction.mock.calls[0].arguments[1], { isolationLevel: "Serializable" });
});

test("update: a depended-on gate can still be edited in place or moved to no project", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: "proj-1",
    contractId: null,
    status: "PENDING",
    paidAt: null,
  }));
  milestone.count.mock.mockImplementation(async () => 1);

  for (const projectId of ["proj-1", ""]) {
    await assert.rejects(
      updatePaymentGateAction(REL_ID, GATE_ID, IDLE_STATE, makeForm({ ...VALID, projectId })),
      /REDIRECT/,
    );
  }
  assert.equal(milestone.count.mock.calls.length, 0);
  assert.equal(paymentGate.updateMany.mock.calls.length, 2);
});

test("update: rejects a contract outside the relationship", async () => {
  contract.findFirst.mock.mockImplementation(async () => null);
  const result = await updatePaymentGateAction(
    REL_ID,
    GATE_ID,
    IDLE_STATE,
    makeForm({ ...VALID, contractId: "other-contract" }),
  );
  assert.equal(result.status, "error");
  assert.ok(result.errors.contractId);
  assert.deepEqual(argsOf(contract.findFirst).where, {
    id: "other-contract",
    clientRelationshipId: REL_ID,
    status: { not: "VOIDED" },
  });
  assert.equal(paymentGate.updateMany.mock.calls.length, 0);
});

test("update: keeps a voided contract selectable when the gate already uses it", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: null,
    contractId: "contract-1",
    status: "PENDING",
    paidAt: null,
  }));
  await assert.rejects(
    updatePaymentGateAction(
      REL_ID,
      GATE_ID,
      IDLE_STATE,
      makeForm({ ...VALID, contractId: "contract-1" }),
    ),
    /REDIRECT/,
  );
  assert.equal(argsOf(contract.findFirst).where.status, undefined);
  assert.equal(argsOf(paymentGate.updateMany).data.contractId, "contract-1");
});

// ─── updatePaymentGateStatusAction ─────────────────────────────────────────

test("status: rejects an unknown status", async () => {
  const result = await updatePaymentGateStatusAction(
    REL_ID,
    GATE_ID,
    { status: "idle" },
    makeForm({ status: "NOPE" }),
  );
  assert.equal(result.status, "error");
  assert.equal(paymentGate.updateMany.mock.calls.length, 0);
});

test("status: will not mark ATTACHED without a Stripe URL on record", async () => {
  const result = await updatePaymentGateStatusAction(
    REL_ID,
    GATE_ID,
    { status: "idle" },
    makeForm({ status: "ATTACHED" }),
  );
  assert.equal(result.status, "error");
  assert.match(result.error ?? "", /Stripe URL/);
  assert.equal(paymentGate.updateMany.mock.calls.length, 0);
});

test("status: will not mark ATTACHED while the saved link is not on stripe.com", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: null,
    stripeUrl: "https://pay.stripe.com.evil.example/x",
    status: "PENDING",
    paidAt: null,
  }));
  const result = await updatePaymentGateStatusAction(
    REL_ID,
    GATE_ID,
    { status: "idle" },
    makeForm({ status: "ATTACHED" }),
  );
  assert.equal(result.status, "error");
  assert.match(result.error ?? "", /stripe\.com/);
  assert.equal(paymentGate.updateMany.mock.calls.length, 0);
});

test("status: marks PAID scoped by relationship and revalidates the project", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: "proj-9",
    stripeUrl: "https://pay.stripe.com/x",
  }));
  const result = await updatePaymentGateStatusAction(
    REL_ID,
    GATE_ID,
    { status: "idle" },
    makeForm({ status: "PAID" }),
  );
  assert.equal(result.status, "idle");
  const args = argsOf(paymentGate.updateMany);
  assert.deepEqual(args.where, { id: GATE_ID, clientRelationshipId: REL_ID });
  assert.equal(args.data.status, "PAID");
  assert.ok(args.data.paidAt instanceof Date, "moving to PAID stamps paidAt");
  const revalidated = revalidatePath.mock.calls.map((c) => c.arguments[0]);
  assert.ok(revalidated.includes(`/admin/relationships/${REL_ID}/projects/proj-9`));
});

test("status: leaving PAID clears the paid date", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: GATE_ID,
    projectId: null,
    stripeUrl: null,
    status: "PAID",
    paidAt: new Date("2026-10-04T15:00:00Z"),
  }));
  const result = await updatePaymentGateStatusAction(
    REL_ID,
    GATE_ID,
    { status: "idle" },
    makeForm({ status: "WAIVED" }),
  );
  assert.equal(result.status, "idle");
  assert.deepEqual(argsOf(paymentGate.updateMany).data, { status: "WAIVED", paidAt: null });
});

// ─── deletePaymentGateAction ───────────────────────────────────────────────

test("delete: refuses non-admins before touching the database", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const result = await deletePaymentGateAction(REL_ID, GATE_ID, {}, new FormData());
  assert.match(result.error ?? "", /not authorized/i);
  assert.equal($transaction.mock.calls.length, 0);
  assert.equal(paymentGate.deleteMany.mock.calls.length, 0);
});

test("delete: reports a gate outside the relationship as gone", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => null);
  const result = await deletePaymentGateAction(REL_ID, GATE_ID, {}, new FormData());
  assert.match(result.error ?? "", /no longer exists/);
  assert.deepEqual(argsOf(paymentGate.findFirst).where, {
    id: GATE_ID,
    clientRelationshipId: REL_ID,
  });
  assert.equal(paymentGate.deleteMany.mock.calls.length, 0);
});

test("delete: refuses a PAID gate", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    status: "PAID",
    projectId: null,
  }));
  const result = await deletePaymentGateAction(REL_ID, GATE_ID, {}, new FormData());
  assert.equal(result.error, "A paid payment can’t be deleted.");
  assert.equal(paymentGate.deleteMany.mock.calls.length, 0);
});

test("delete: refuses a gate a milestone depends on", async () => {
  milestone.count.mock.mockImplementation(async () => 2);
  const result = await deletePaymentGateAction(REL_ID, GATE_ID, {}, new FormData());
  assert.match(result.error ?? "", /milestone depends on this payment/);
  assert.deepEqual(argsOf(milestone.count).where, {
    clientRelationshipId: REL_ID,
    paymentDependencyId: GATE_ID,
  });
  assert.equal(paymentGate.deleteMany.mock.calls.length, 0);
});

test("delete: removes the gate scoped by relationship and returns to the list", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    status: "ATTACHED",
    projectId: "proj-3",
  }));
  await assert.rejects(
    deletePaymentGateAction(REL_ID, GATE_ID, {}, new FormData()),
    /REDIRECT/,
  );
  assert.deepEqual(argsOf(paymentGate.deleteMany).where, {
    id: GATE_ID,
    clientRelationshipId: REL_ID,
    status: { not: "PAID" },
  });
  assert.deepEqual($transaction.mock.calls[0].arguments[1], { isolationLevel: "Serializable" });
  assert.equal(redirect.mock.calls[0].arguments[0], `/admin/relationships/${REL_ID}/payment-gates`);
  const revalidated = revalidatePath.mock.calls.map((c) => c.arguments[0]);
  assert.ok(revalidated.includes(`/admin/relationships/${REL_ID}/projects/proj-3`));
  assert.ok(revalidated.includes("/portal/payments"));
});
