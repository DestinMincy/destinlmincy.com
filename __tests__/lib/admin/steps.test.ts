import assert from "node:assert/strict";
import test from "node:test";

import { deriveSteps, openBalance, stepItemId, stepShort, stepTitle } from "@/lib/admin/steps";
import type { StepSource } from "@/lib/admin/steps";

const reminders = { lastReminderAt: null, reminderCount: 0 };
const at = new Date("2026-11-01T12:00:00Z");

/** Rows as STEP_SOURCE_SELECT returns them: its `where` clauses already filtered them. */
const source: StepSource = {
  id: "rel-1",
  name: "Copper & Ink",
  lifecycle: "PROPOSAL",
  primaryContactName: "Sam Rivera",
  contracts: [{ id: "c1", status: "SENT_FOR_SIGNING", updatedAt: at, sentAt: at, ...reminders }],
  paymentGates: [
    {
      id: "g1",
      label: "Deposit",
      status: "ATTACHED",
      paymentType: "DEPOSIT",
      amount: { toString: () => "0.10" },
      currency: "USD",
      dueDate: null,
      createdAt: at,
      firstRequestedAt: null,
      ...reminders,
    },
    {
      id: "g2",
      label: "Milestone 2",
      status: "ATTACHED",
      paymentType: "MILESTONE_PAYMENT",
      amount: { toString: () => "0.20" },
      currency: "USD",
      dueDate: null,
      createdAt: at,
      firstRequestedAt: null,
      ...reminders,
    },
  ],
  milestones: [
    {
      id: "m1",
      number: 3,
      projectId: "p1",
      title: "Launch",
      status: "READY_FOR_REVIEW",
      approvalRequired: true,
      updatedAt: at,
      readyForReviewAt: at,
      approvals: [],
      ...reminders,
    },
    {
      id: "m2",
      number: 4,
      projectId: "p1",
      title: "Handover",
      status: "IN_PROGRESS",
      approvalRequired: true,
      updatedAt: at,
      readyForReviewAt: null,
      approvals: [{ action: "CHANGES_REQUESTED", note: "Shorter intro" }],
      ...reminders,
    },
  ],
};

test("deriveSteps: yours first, then one client step per contract, gate and review", () => {
  const steps = deriveSteps(source, at);
  assert.deepEqual(
    steps.map((s) => [s.on, s.kind]),
    [
      ["you", "changes-requested"],
      ["you", "send-proposal"],
      ["client", "milestone-review"],
      ["client", "contract-signing"],
      ["client", "gate-unpaid"],
      ["client", "gate-unpaid"],
    ],
  );
  assert.deepEqual(
    steps.flatMap((s) => (s.on === "client" ? [stepItemId(s)] : [])),
    ["m1", "c1", "g1", "g2"],
  );
});

test("stepShort reads as the title for your steps and as the client's task otherwise", () => {
  const steps = deriveSteps(source, at);
  assert.deepEqual(steps.map(stepShort), [
    stepTitle(steps[0]),
    "Send proposal",
    "Approve milestone 3",
    "Sign contract",
    "Pay deposit",
    "Pay Milestone 2",
  ]);
  assert.equal(stepShort(steps[0]), "Changes requested on “Handover”");
});

test("a contracted relationship with no live contract asks for one", () => {
  const steps = deriveSteps({ ...source, lifecycle: "CONTRACTED", contracts: [], milestones: [] }, at);
  assert.equal(steps[0].kind, "generate-contract");
});

test("openBalance sums the loaded gates per currency", () => {
  assert.equal(openBalance(source), "$0.30");
  assert.equal(openBalance({ paymentGates: [] }), null);
});
