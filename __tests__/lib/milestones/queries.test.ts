import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

const milestone = prismaModel("findMany", "findFirst", "create", "updateMany", "deleteMany");
const milestoneApproval = prismaModel("create");
const deliverable = prismaModel("findMany", "create", "updateMany", "deleteMany");
const project = prismaModel("findFirst");
const paymentGate = prismaModel("findFirst");

/** Milestone writes run inside a transaction; the mock passes the same models. */
const tx = { milestone, milestoneApproval, deliverable, project, paymentGate };
const $transaction = mock.fn<
  (run: (client: typeof tx) => Promise<unknown>) => Promise<unknown>
>(async (run) => run(tx));

mock.module("@/lib/db/client", {
  namedExports: {
    prisma: { $transaction, milestone, milestoneApproval, deliverable, project, paymentGate },
  },
});

type Queries = typeof import("@/lib/milestones/queries");

let createMilestone: Queries["createMilestone"];
let updateMilestone: Queries["updateMilestone"];
let deleteMilestone: Queries["deleteMilestone"];
let listMilestones: Queries["listMilestones"];
let addMilestoneApproval: Queries["addMilestoneApproval"];
let listDeliverables: Queries["listDeliverables"];
let createDeliverable: Queries["createDeliverable"];

before(async () => {
  ({
    createMilestone,
    updateMilestone,
    deleteMilestone,
    listMilestones,
    addMilestoneApproval,
    listDeliverables,
    createDeliverable,
  } = await import("@/lib/milestones/queries"));
});

beforeEach(() => {
  resetModels(milestone, milestoneApproval, deliverable, project, paymentGate);
  $transaction.mock.resetCalls();
  project.findFirst.mock.mockImplementation(async () => ({ id: "proj-1" }));
  paymentGate.findFirst.mock.mockImplementation(async () => ({ projectId: "proj-1" }));
});

// ── Milestones ───────────────────────────────────────────────────────────────

test("createMilestone with approvalRequired=true persists the flag", async () => {
  milestone.create.mock.mockImplementation(async () => ({ id: "ms-new" }));

  const targetDate = new Date("2026-04-01T00:00:00.000Z");

  const created = await createMilestone({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    title: "Design sign-off",
    status: "IN_PROGRESS",
    targetDate,
    clientFacingUpdate: "Ready for your review",
    paymentDependencyId: "gate-1",
    approvalRequired: true,
  });

  assert.deepEqual(created, { status: "saved", id: "ms-new" });
  assert.deepEqual(argsOf(paymentGate.findFirst).where, {
    id: "gate-1",
    clientRelationshipId: "rel-1",
  });

  assert.deepEqual(argsOf(milestone.create).data, {
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    number: 1,
    title: "Design sign-off",
    status: "IN_PROGRESS",
    targetDate,
    clientFacingUpdate: "Ready for your review",
    paymentDependencyId: "gate-1",
    approvalRequired: true,
  });
});

test("createMilestone numbers the milestone one past the project's highest", async () => {
  milestone.findFirst.mock.mockImplementation(async () => ({ number: 6 }));
  milestone.create.mock.mockImplementation(async () => ({ id: "ms-new" }));

  await createMilestone({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    title: "Launch",
  });

  assert.deepEqual(argsOf(milestone.findFirst), {
    where: { projectId: "proj-1" },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  assert.equal(argsOf(milestone.create).data.number, 7);
});

test("createMilestone defaults approvalRequired to false and status to PLANNED", async () => {
  milestone.create.mock.mockImplementation(async () => ({ id: "ms-new" }));

  await createMilestone({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    title: "Kickoff",
  });

  const { data } = argsOf(milestone.create);
  assert.equal(data.approvalRequired, false);
  assert.equal(data.status, "PLANNED");
  assert.equal(data.targetDate, null);
  assert.equal(data.paymentDependencyId, null);
});

test("createMilestone retries a serialization conflict from a fresh read", async () => {
  let calls = 0;
  milestone.create.mock.mockImplementation(async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error("write conflict"), { code: "P2034" });
    return { id: "ms-retry" };
  });

  const created = await createMilestone({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    title: "Retried",
  });

  assert.deepEqual(created, { status: "saved", id: "ms-retry" });
  assert.equal($transaction.mock.callCount(), 2);
});

test("createMilestone does not retry other errors", async () => {
  milestone.create.mock.mockImplementation(async () => {
    throw Object.assign(new Error("boom"), { code: "P2003" });
  });

  await assert.rejects(
    createMilestone({ clientRelationshipId: "rel-1", projectId: "proj-1", title: "No retry" }),
    /boom/,
  );
  assert.equal($transaction.mock.callCount(), 1);
});

test("listMilestones scopes to the relationship and can filter by project", async () => {
  milestone.findMany.mock.mockImplementation(async () => []);

  await listMilestones("rel-1", { projectId: "proj-1" });

  assert.deepEqual(argsOf(milestone.findMany).where, {
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
  });
});

test("createMilestone rejects a payment gate from another project and writes nothing", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({ projectId: "proj-2" }));

  const result = await createMilestone({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    title: "Launch",
    paymentDependencyId: "gate-other-project",
  });

  assert.deepEqual(result, { status: "payment-dependency-invalid" });
  assert.equal(milestone.create.mock.callCount(), 0);
});

test("createMilestone rejects a payment gate outside the relationship", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => null);

  const result = await createMilestone({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    title: "Launch",
    paymentDependencyId: "gate-other-relationship",
  });

  assert.deepEqual(result, { status: "payment-dependency-invalid" });
  assert.equal(milestone.create.mock.callCount(), 0);
});

test("createMilestone accepts a relationship-level gate with no project", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({ projectId: null }));
  milestone.create.mock.mockImplementation(async () => ({ id: "ms-new" }));

  const result = await createMilestone({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    title: "Launch",
    paymentDependencyId: "gate-relationship",
  });

  assert.deepEqual(result, { status: "saved", id: "ms-new" });
});

// ── Approval switched on while in review (Unit 17 R9) ───────────────────────

const REVIEW_CYCLE = new Date("2026-11-20T09:00:00.000Z");

/** The milestone as `updateMilestone` reads it before writing. */
function storedMilestone(overrides: Record<string, unknown> = {}) {
  milestone.findFirst.mock.mockImplementation(async () => ({
    projectId: "proj-1",
    updatedAt: new Date("2026-11-21T00:00:00.000Z"),
    status: "READY_FOR_REVIEW",
    approvalRequired: false,
    readyForReviewAt: REVIEW_CYCLE,
    reminderCount: 0,
    ...overrides,
  }));
  milestone.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
}

test("updateMilestone reports approval switched on for a milestone that stays in review", async () => {
  storedMilestone();

  // The edit form always sends the status; a partial update may leave it out.
  for (const data of [
    { status: "READY_FOR_REVIEW" as const, approvalRequired: true },
    { approvalRequired: true },
  ]) {
    const result = await updateMilestone("ms-1", "rel-1", data);
    assert.deepEqual(result, {
      status: "saved",
      id: "ms-1",
      approvalSwitchedOnInReview: { readyForReviewAt: REVIEW_CYCLE },
    });
  }
  // Staying in review is not a new cycle: the wait and reminders are untouched.
  assert.equal("readyForReviewAt" in argsOf(milestone.updateMany).data, false);
});

test("updateMilestone reports nothing when approval was already on, or is not being switched on", async () => {
  const cases: [Record<string, unknown>, Parameters<Queries["updateMilestone"]>[2]][] = [
    // Already required: the email went out when it entered review.
    [{ approvalRequired: true }, { status: "READY_FOR_REVIEW", approvalRequired: true }],
    // Switched off, or an edit that leaves approval alone.
    [{ approvalRequired: true }, { approvalRequired: false }],
    [{}, { title: "Renamed" }],
    // A reminder in this cycle means the client was already emailed about it.
    [{ reminderCount: 1 }, { status: "READY_FOR_REVIEW", approvalRequired: true }],
    // Not in review before, or leaving it now: entering review has its own email.
    [{ status: "IN_PROGRESS" }, { status: "READY_FOR_REVIEW", approvalRequired: true }],
    [{ status: "IN_PROGRESS" }, { approvalRequired: true }],
    [{}, { status: "IN_PROGRESS", approvalRequired: true }],
  ];

  for (const [stored, data] of cases) {
    storedMilestone(stored);
    const result = await updateMilestone("ms-1", "rel-1", data);
    assert.deepEqual(result, { status: "saved", id: "ms-1" }, JSON.stringify({ stored, data }));
  }
});

test("updateMilestone reports nothing when the write lost to a newer edit", async () => {
  storedMilestone();
  milestone.updateMany.mock.mockImplementation(async () => ({ count: 0 }));

  const result = await updateMilestone("ms-1", "rel-1", { approvalRequired: true });

  assert.deepEqual(result, { status: "stale" });
});

test("updateMilestone retries a serialization conflict from a fresh read", async () => {
  storedMilestone();
  let calls = 0;
  milestone.updateMany.mock.mockImplementation(async () => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error("write conflict"), { code: "P2034" });
    return { count: 1 };
  });

  const result = await updateMilestone("ms-1", "rel-1", { title: "Retried" });

  assert.deepEqual(result, { status: "saved", id: "ms-1" });
  assert.equal($transaction.mock.callCount(), 2);
  assert.equal(milestone.findFirst.mock.callCount(), 2);
});

test("deleteMilestone retries a serialization conflict and gives up after three attempts", async () => {
  milestone.findFirst.mock.mockImplementation(async () => ({
    id: "ms-1",
    _count: { approvals: 0 },
  }));
  deliverable.deleteMany.mock.mockImplementation(async () => {
    throw Object.assign(new Error("write conflict"), { code: "P2034" });
  });

  await assert.rejects(deleteMilestone("ms-1", "rel-1", "proj-1"), /write conflict/);
  assert.equal($transaction.mock.callCount(), 3);
});

// ── Milestone approvals ──────────────────────────────────────────────────────

/**
 * Stages a milestone the approval path will accept. Eligibility is read
 * before anything is written, so these two mocks decide the outcome.
 */
function reviewableMilestone(
  overrides: { status?: string; approvalRequired?: boolean } = {},
) {
  milestone.findFirst.mock.mockImplementation(async () => ({
    id: "ms-1",
    status: overrides.status ?? "READY_FOR_REVIEW",
    approvalRequired: overrides.approvalRequired ?? true,
  }));
  milestone.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
}

test("addMilestoneApproval creates a record with actor, action, and note", async () => {
  reviewableMilestone();
  milestoneApproval.create.mock.mockImplementation(async () => ({
    id: "appr-1",
  }));

  const created = await addMilestoneApproval({
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    actorName: "Dana Client",
    action: "CHANGES_REQUESTED",
    note: "Please adjust the header spacing.",
  });

  assert.deepEqual(created, {
    status: "recorded",
    milestoneStatus: "IN_PROGRESS",
  });

  assert.deepEqual(argsOf(milestoneApproval.create).data, {
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    actorName: "Dana Client",
    action: "CHANGES_REQUESTED",
    note: "Please adjust the header spacing.",
  });
});

test("addMilestoneApproval records an APPROVED action with no note", async () => {
  reviewableMilestone();
  milestoneApproval.create.mock.mockImplementation(async () => ({
    id: "appr-2",
  }));

  const result = await addMilestoneApproval({
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    action: "APPROVED",
  });

  assert.deepEqual(result, { status: "recorded", milestoneStatus: "APPROVED" });

  const { data } = argsOf(milestoneApproval.create);
  assert.equal(data.action, "APPROVED");
  assert.equal(data.note, null);
  assert.equal(data.actorName, null);
  assert.equal(data.actorClerkUserId, "user_abc");
});

test("addMilestoneApproval refuses a milestone that is not up for review", async () => {
  reviewableMilestone({ status: "PLANNED" });

  const result = await addMilestoneApproval({
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    action: "APPROVED",
  });

  assert.deepEqual(result, {
    status: "not-reviewable",
    milestoneStatus: "PLANNED",
  });
  assert.equal(
    milestoneApproval.create.mock.callCount(),
    0,
    "an ineligible review must not be written to history",
  );
});

test("addMilestoneApproval refuses a milestone that does not require approval", async () => {
  reviewableMilestone({ approvalRequired: false });

  const result = await addMilestoneApproval({
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    action: "APPROVED",
  });

  assert.deepEqual(result, { status: "approval-not-required" });
  assert.equal(milestoneApproval.create.mock.callCount(), 0);
});

test("addMilestoneApproval scopes its lookup to the relationship, project and unarchived projects", async () => {
  reviewableMilestone();

  await addMilestoneApproval({
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    actorClerkUserId: "user_abc",
    action: "APPROVED",
  });

  assert.deepEqual(argsOf(milestone.findFirst).where, {
    id: "ms-1",
    clientRelationshipId: "rel-1",
    project: { status: { not: "ARCHIVED" } },
    projectId: "proj-1",
  });
});

test("the status move is conditional on the milestone still being up for review", async () => {
  reviewableMilestone();

  await addMilestoneApproval({
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    action: "APPROVED",
  });

  const write = argsOf(milestone.updateMany);
  assert.equal(
    write.where.status,
    "READY_FOR_REVIEW",
    "a concurrent decision must lose rather than both applying",
  );
  assert.deepEqual(write.data, { status: "APPROVED" });
});

test("losing the status race records nothing", async () => {
  reviewableMilestone();
  milestone.updateMany.mock.mockImplementation(async () => ({ count: 0 }));

  const result = await addMilestoneApproval({
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    action: "APPROVED",
  });

  assert.equal(result.status, "not-reviewable");
  assert.equal(milestoneApproval.create.mock.callCount(), 0);
});

// ── Deliverables ─────────────────────────────────────────────────────────────

test("listDeliverables filters by visibility", async () => {
  deliverable.findMany.mock.mockImplementation(async () => []);

  await listDeliverables("rel-1", { visibility: "CLIENT" });

  assert.deepEqual(argsOf(deliverable.findMany).where, {
    clientRelationshipId: "rel-1",
    visibility: "CLIENT",
  });
});

test("listDeliverables filters by visibility together with project and milestone", async () => {
  deliverable.findMany.mock.mockImplementation(async () => []);

  await listDeliverables("rel-1", {
    projectId: "proj-1",
    milestoneId: "ms-1",
    visibility: "ADMIN_ONLY",
  });

  assert.deepEqual(argsOf(deliverable.findMany).where, {
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    milestoneId: "ms-1",
    visibility: "ADMIN_ONLY",
  });
});

test("listDeliverables omits the visibility clause when unfiltered", async () => {
  deliverable.findMany.mock.mockImplementation(async () => []);

  await listDeliverables("rel-1");

  const { where } = argsOf(deliverable.findMany);
  assert.deepEqual(where, { clientRelationshipId: "rel-1" });
  assert.ok(!("visibility" in where));
});

test("createDeliverable defaults visibility to CLIENT and type to LINK", async () => {
  deliverable.create.mock.mockImplementation(async () => ({ id: "del-1" }));

  await createDeliverable({
    clientRelationshipId: "rel-1",
    label: "Staging link",
  });

  const { data } = argsOf(deliverable.create);
  assert.equal(data.visibility, "CLIENT");
  assert.equal(data.type, "LINK");
});

test("createDeliverable keeps an explicit ADMIN_ONLY visibility", async () => {
  deliverable.create.mock.mockImplementation(async () => ({ id: "del-2" }));

  await createDeliverable({
    clientRelationshipId: "rel-1",
    label: "Internal audit notes",
    visibility: "ADMIN_ONLY",
  });

  assert.equal(argsOf(deliverable.create).data.visibility, "ADMIN_ONLY");
});
