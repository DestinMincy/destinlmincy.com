import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import test, { before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";
import { EMPTY_MILESTONE_FORM_VALUES } from "@/lib/milestones/types";
import { EMPTY_PAYMENT_GATE_FORM_VALUES } from "@/lib/payment-gates/types";

/**
 * Where the notification emails fire (Unit 17 R9): only on the transitions
 * the boards promise, never on every save, only after the write succeeded,
 * and a failing notification never reaches the action. The event functions
 * are stubbed; the real `queueNotification` runs them detached here (no
 * request scope, so `after()` is not available).
 */
const notifyMilestoneReadyForReview = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const notifyMilestoneApprovalSwitchedOn = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const notifyPaymentRequested = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const notifyContractSent = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const notifyAdminOfMilestoneDecision = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const allEvents = [
  notifyMilestoneReadyForReview,
  notifyMilestoneApprovalSwitchedOn,
  notifyPaymentRequested,
  notifyContractSent,
  notifyAdminOfMilestoneDecision,
];

const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();
const createMilestone = mock.fn<(input: unknown) => Promise<unknown>>();
const updateMilestone = mock.fn<(...args: unknown[]) => Promise<unknown>>();

const paymentGate = prismaModel("create", "findFirst", "updateMany");
const clientRelationship = prismaModel("findUnique");
const project = prismaModel("findFirst");
const contract = prismaModel("findFirst", "updateMany");
// The gate update checks milestone dependencies and writes in one transaction.
const gateTransaction = { paymentGate, milestone: { count: async () => 0 } };
const $transaction = async (run: (tx: typeof gateTransaction) => Promise<unknown>) =>
  run(gateTransaction);

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", {
  namedExports: { prisma: { paymentGate, clientRelationship, project, contract, $transaction } },
});
mock.module("@/lib/milestones/queries", {
  namedExports: { createMilestone, updateMilestone, createProjectDeliverable: mock.fn(), deleteMilestone: mock.fn() },
});
mock.module("@/lib/notifications/events", {
  namedExports: {
    notifyMilestoneReadyForReview,
    notifyMilestoneApprovalSwitchedOn,
    notifyPaymentRequested,
    notifyContractSent,
    notifyAdminOfMilestoneDecision,
  },
});

type MilestoneActions = typeof import("@/lib/milestones/actions");
type GateActions = typeof import("@/lib/payment-gates/actions");
type Workflow = typeof import("@/lib/docusign/workflow");
let milestones: MilestoneActions;
let gates: GateActions;
let sendContractToDocuSign: Workflow["sendContractToDocuSign"];

const REL_ID = "rel-1";
const TOKEN = "2026-10-15T12:00:00.000Z";
const MILESTONE_IDLE = { status: "idle" as const, values: EMPTY_MILESTONE_FORM_VALUES, errors: {} };
const GATE_IDLE = { status: "idle" as const, values: EMPTY_PAYMENT_GATE_FORM_VALUES, errors: {} };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const IN_REVIEW = { title: "Order dashboard", status: "READY_FOR_REVIEW", approvalRequired: "true" };
const ATTACHED = {
  label: "Deposit",
  status: "ATTACHED",
  paymentType: "DEPOSIT",
  stripeUrl: "https://invoice.stripe.com/i/abc",
};

before(async () => {
  milestones = await import("@/lib/milestones/actions");
  gates = await import("@/lib/payment-gates/actions");
  ({ sendContractToDocuSign } = await import("@/lib/docusign/workflow"));
});

beforeEach(() => {
  resetModels(paymentGate, clientRelationship, project, contract);
  for (const fn of [getAdminUser, revalidatePath, redirect, createMilestone, updateMilestone, ...allEvents]) {
    fn.mock.resetCalls();
  }
  for (const fn of allEvents) fn.mock.mockImplementation(async () => ({ status: "sent", sent: 1 }));
  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  redirect.mock.mockImplementation(() => {
    throw new Error("REDIRECT");
  });
  createMilestone.mock.mockImplementation(async () => ({ status: "saved", id: "ms-1" }));
  updateMilestone.mock.mockImplementation(async () => ({ status: "saved", id: "ms-1" }));
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ id: REL_ID }));
  project.findFirst.mock.mockImplementation(async () => ({ id: "proj-1" }));
  paymentGate.create.mock.mockImplementation(async () => ({ id: "gate-new" }));
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: "gate-1",
    projectId: null,
    stripeUrl: "https://invoice.stripe.com/i/abc",
  }));
  paymentGate.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
});

async function redirected(run: () => Promise<unknown>): Promise<void> {
  await assert.rejects(run, /REDIRECT/);
  await flush();
}

// ── Milestones ───────────────────────────────────────────────────────────────

test("creating a milestone in review that needs approval announces it, after the write", async () => {
  const before = Date.now();
  await redirected(() =>
    milestones.createMilestoneAction(REL_ID, "proj-1", MILESTONE_IDLE, form(IN_REVIEW)),
  );

  assert.equal(notifyMilestoneReadyForReview.mock.callCount(), 1);
  const [rel, id, since] = notifyMilestoneReadyForReview.mock.calls[0]!.arguments as [string, string, Date];
  assert.equal(rel, REL_ID);
  assert.equal(id, "ms-1");
  assert.ok(since.getTime() >= before && since.getTime() <= Date.now());
});

test("a milestone save outside review, or without approval, announces nothing", async () => {
  for (const fields of <Record<string, string>[]>[
    { title: "Launch", status: "IN_PROGRESS", approvalRequired: "true" },
    { title: "Launch", status: "PLANNED" },
    { title: "Launch", status: "READY_FOR_REVIEW" },
  ]) {
    await redirected(() =>
      milestones.createMilestoneAction(REL_ID, "proj-1", MILESTONE_IDLE, form(fields)),
    );
    await redirected(() =>
      milestones.updateMilestoneAction(
        "ms-1",
        REL_ID,
        "proj-1",
        MILESTONE_IDLE,
        form({ ...fields, concurrencyToken: TOKEN }),
      ),
    );
  }
  assert.equal(notifyMilestoneReadyForReview.mock.callCount(), 0);
});

test("updating into review hands the event the write's start time, so a re-save sends nothing", async () => {
  // The event (tested in events.test.ts) only emails when readyForReviewAt is
  // not older than this time, which a milestone already in review fails.
  const before = Date.now();
  await redirected(() =>
    milestones.updateMilestoneAction(
      "ms-1",
      REL_ID,
      "proj-1",
      MILESTONE_IDLE,
      form({ ...IN_REVIEW, concurrencyToken: TOKEN }),
    ),
  );

  assert.equal(notifyMilestoneReadyForReview.mock.callCount(), 1);
  const since = notifyMilestoneReadyForReview.mock.calls[0]!.arguments[2] as Date;
  assert.ok(since.getTime() >= before);
});

test("switching approval on for a milestone already in review announces it once, for that cycle", async () => {
  const cycle = new Date("2026-11-20T09:00:00.000Z");
  updateMilestone.mock.mockImplementation(async () => ({
    status: "saved",
    id: "ms-1",
    approvalSwitchedOnInReview: { readyForReviewAt: cycle },
  }));

  await redirected(() =>
    milestones.updateMilestoneAction(
      "ms-1",
      REL_ID,
      "proj-1",
      MILESTONE_IDLE,
      form({ ...IN_REVIEW, concurrencyToken: TOKEN }),
    ),
  );

  assert.equal(notifyMilestoneApprovalSwitchedOn.mock.callCount(), 1);
  assert.deepEqual(notifyMilestoneApprovalSwitchedOn.mock.calls[0]?.arguments, [REL_ID, "ms-1", cycle]);
  // One email, not two: the entered-review event is not queued as well.
  assert.equal(notifyMilestoneReadyForReview.mock.callCount(), 0);
});

test("a milestone write that did not save announces nothing", async () => {
  updateMilestone.mock.mockImplementation(async () => ({ status: "stale" }));

  const state = await milestones.updateMilestoneAction(
    "ms-1",
    REL_ID,
    "proj-1",
    MILESTONE_IDLE,
    form({ ...IN_REVIEW, concurrencyToken: TOKEN }),
  );
  await flush();

  assert.equal(state.status, "error");
  assert.equal(notifyMilestoneReadyForReview.mock.callCount(), 0);
});

test("a failing notification never reaches the milestone action", async () => {
  notifyMilestoneReadyForReview.mock.mockImplementation(async () => {
    throw new Error("SES exploded");
  });
  const error = mock.method(console, "error", () => undefined);
  try {
    // Same outcome as without notifications: the save redirects.
    await redirected(() =>
      milestones.createMilestoneAction(REL_ID, "proj-1", MILESTONE_IDLE, form(IN_REVIEW)),
    );
    assert.equal(notifyMilestoneReadyForReview.mock.callCount(), 1);
    assert.deepEqual(error.mock.calls[0]?.arguments, [
      "Notification failed (milestone ready for review)",
      "SES exploded",
    ]);
  } finally {
    error.mock.restore();
  }
});

// ── Payment gates ────────────────────────────────────────────────────────────

test("creating an ATTACHED gate announces the payment; a PENDING one does not", async () => {
  await redirected(() => gates.createPaymentGateAction(REL_ID, GATE_IDLE, form(ATTACHED)));
  assert.equal(notifyPaymentRequested.mock.callCount(), 1);
  assert.deepEqual(notifyPaymentRequested.mock.calls[0]?.arguments, [REL_ID, "gate-new"]);

  await redirected(() =>
    gates.createPaymentGateAction(REL_ID, GATE_IDLE, form({ ...ATTACHED, status: "PENDING" })),
  );
  assert.equal(notifyPaymentRequested.mock.callCount(), 1);
});

test("editing a gate announces only its first ATTACHED", async () => {
  // First time: markFirstRequested writes firstRequestedAt (count 1).
  await redirected(() =>
    gates.updatePaymentGateAction(REL_ID, "gate-1", GATE_IDLE, form(ATTACHED)),
  );
  assert.equal(notifyPaymentRequested.mock.callCount(), 1);
  assert.deepEqual(notifyPaymentRequested.mock.calls[0]?.arguments, [REL_ID, "gate-1"]);

  // Saved again while attached: firstRequestedAt is already set (count 0).
  let call = 0;
  paymentGate.updateMany.mock.mockImplementation(async () => ({ count: call++ === 0 ? 1 : 0 }));
  await redirected(() =>
    gates.updatePaymentGateAction(REL_ID, "gate-1", GATE_IDLE, form(ATTACHED)),
  );
  assert.equal(notifyPaymentRequested.mock.callCount(), 1);
});

test("the status button announces the first ATTACHED only, and nothing for other statuses", async () => {
  const idle = { status: "idle" as const };
  await gates.updatePaymentGateStatusAction(REL_ID, "gate-1", idle, form({ status: "ATTACHED" }));
  await flush();
  assert.equal(notifyPaymentRequested.mock.callCount(), 1);

  let call = 0;
  paymentGate.updateMany.mock.mockImplementation(async () => ({ count: call++ === 0 ? 1 : 0 }));
  await gates.updatePaymentGateStatusAction(REL_ID, "gate-1", idle, form({ status: "ATTACHED" }));
  await gates.updatePaymentGateStatusAction(REL_ID, "gate-1", idle, form({ status: "PAID" }));
  await flush();
  assert.equal(notifyPaymentRequested.mock.callCount(), 1);
});

// ── DocuSign send ────────────────────────────────────────────────────────────

function unsentContract(overrides: Record<string, unknown> = {}) {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c-1",
    signerEmail: "sam@laurel.example",
    docusignEnvelopeId: null,
    sentAt: null,
    s3Key: "contracts/rel-1/a.pdf",
    s3Bucket: "bucket",
    templateVersion: { contractTemplate: { name: "Service agreement" } },
    ...overrides,
  }));
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
}

const docusign = {
  createEnvelope: async () => ({ envelopeId: "env-1", status: "sent" }),
  getPdf: async () => Buffer.from("%PDF"),
  admin: { email: "destin@example.com", name: "Destin" },
  webhookUrl: "https://app.example.com/api/webhooks/docusign",
};

test("the first successful DocuSign send announces the contract", async () => {
  unsentContract();

  const result = await sendContractToDocuSign(REL_ID, "c-1", docusign);
  await flush();

  assert.deepEqual(result, { status: "sent", envelopeId: "env-1" });
  assert.equal(notifyContractSent.mock.callCount(), 1);
  assert.deepEqual(notifyContractSent.mock.calls[0]?.arguments, [REL_ID, "c-1"]);
});

test("a send of a contract that was sent before, or a failed send, announces nothing", async () => {
  unsentContract({ sentAt: new Date("2026-11-01T00:00:00.000Z") });
  await sendContractToDocuSign(REL_ID, "c-1", docusign);

  unsentContract();
  await assert.rejects(
    sendContractToDocuSign(REL_ID, "c-1", {
      ...docusign,
      createEnvelope: async () => {
        throw new Error("DocuSign down");
      },
    }),
    /DocuSign down/,
  );
  await flush();

  assert.equal(notifyContractSent.mock.callCount(), 0);
});
