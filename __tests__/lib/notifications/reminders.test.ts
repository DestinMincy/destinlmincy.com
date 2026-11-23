import assert from "node:assert/strict";
import test, { afterEach, before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * Admin "Send reminder" and "Nudge" (Unit 17 R9), through the real server
 * actions and the real claim in `lib/notifications/reminder-claims.ts`.
 * Prisma and SES are stubbed. The 24-hour rule holds on the server, and a
 * claim is rolled back whenever no email went out.
 */
const sesSend = mock.fn<(command: unknown) => Promise<unknown>>(async () => ({}));
class SESv2Client {
  send(command: unknown) {
    return sesSend(command);
  }
}
class SendEmailCommand {
  constructor(public input: unknown) {}
}

const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const paymentGate = prismaModel("findFirst", "updateMany");
const milestone = prismaModel("findFirst", "updateMany");
const clientUser = prismaModel("findMany");
/** The milestone claim and rollback are raw SQL (they must not bump `updatedAt`). */
const executeRaw = mock.fn<(strings: TemplateStringsArray, ...values: unknown[]) => Promise<number>>(
  async () => 1,
);

neutraliseServerOnly();
mockPackage("@aws-sdk/client-sesv2", { SESv2Client, SendEmailCommand });
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath });
mock.module("@/lib/db/client", {
  namedExports: { prisma: { paymentGate, milestone, clientUser, $executeRaw: executeRaw } },
});

/** One raw statement: its SQL with `?` for each parameter, and the parameters. */
function rawStatement(call = 0): { sql: string; values: unknown[] } {
  const invocation = executeRaw.mock.calls[call];
  assert.ok(invocation, `expected raw statement #${call + 1}`);
  const [strings, ...values] = invocation.arguments;
  return { sql: strings.join("?").replace(/\s+/g, " ").trim(), values };
}

type Actions = typeof import("@/lib/notifications/reminders");
let sendPaymentReminderAction: Actions["sendPaymentReminderAction"];
let nudgeMilestoneAction: Actions["nudgeMilestoneAction"];

const DAY_MS = 24 * 60 * 60 * 1000;
const REL_ID = "rel-1";
const savedEnv: Record<string, string | undefined> = {};

before(async () => {
  ({ sendPaymentReminderAction, nudgeMilestoneAction } = await import(
    "@/lib/notifications/reminders"
  ));
});

function attachedGate(overrides: Record<string, unknown> = {}) {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    id: "gate-1",
    status: "ATTACHED",
    stripeUrl: "https://invoice.stripe.com/i/abc",
    projectId: null,
    label: "Deposit",
    amount: "1800",
    currency: "USD",
    dueDate: null,
    lastReminderAt: null,
    reminderCount: 0,
    ...overrides,
  }));
}

function milestoneInReview(overrides: Record<string, unknown> = {}) {
  milestone.findFirst.mock.mockImplementation(async () => ({
    id: "ms-1",
    status: "READY_FOR_REVIEW",
    approvalRequired: true,
    title: "Order dashboard",
    projectId: "proj-1",
    project: { name: "Order system" },
    lastReminderAt: null,
    reminderCount: 0,
    ...overrides,
  }));
}

beforeEach(() => {
  for (const key of ["NOTIFY_FROM_EMAIL", "AWS_REGION", "NOTIFY_ADMIN_EMAIL"]) {
    savedEnv[key] = process.env[key];
  }
  process.env.NOTIFY_FROM_EMAIL = "notifications@example.com";
  process.env.AWS_REGION = "us-east-1";

  resetModels(paymentGate, milestone, clientUser);
  for (const fn of [getAdminUser, revalidatePath, sesSend, executeRaw]) fn.mock.resetCalls();
  executeRaw.mock.mockImplementation(async () => 1);
  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  sesSend.mock.mockImplementation(async () => ({}));
  paymentGate.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  milestone.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  clientUser.findMany.mock.mockImplementation(async () => [
    { email: "sam@laurel.example", name: "Sam Ridley" },
  ]);
  attachedGate();
  milestoneInReview();
});

afterEach(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const info = mock.method(console, "info", () => undefined);
  const error = mock.method(console, "error", () => undefined);
  try {
    return await run();
  } finally {
    info.mock.restore();
    error.mock.restore();
  }
}

function remind() {
  return sendPaymentReminderAction(REL_ID, "gate-1", { status: "idle" }, new FormData());
}

function nudge() {
  return nudgeMilestoneAction(REL_ID, "ms-1", { status: "idle" }, new FormData());
}

// ── Send reminder (payment gates) ────────────────────────────────────────────

test("send reminder claims the 24-hour slot, then emails the client", async () => {
  let claimsBeforeSend = -1;
  sesSend.mock.mockImplementation(async () => {
    claimsBeforeSend = paymentGate.updateMany.mock.callCount();
    return {};
  });
  const before = Date.now();

  const state = await remind();

  assert.deepEqual(state, { status: "success", message: "Reminder sent." });
  assert.equal(claimsBeforeSend, 1);
  assert.equal(sesSend.mock.callCount(), 1);
  assert.equal(paymentGate.updateMany.mock.callCount(), 1);
  const claim = argsOf(paymentGate.updateMany);
  const claimedAt = claim.data.lastReminderAt as Date;
  assert.ok(claimedAt.getTime() >= before);
  assert.deepEqual(claim.data.reminderCount, { increment: 1 });
  assert.deepEqual(claim.where, {
    id: "gate-1",
    clientRelationshipId: REL_ID,
    status: "ATTACHED",
    stripeUrl: { not: null },
    OR: [
      { lastReminderAt: null },
      { lastReminderAt: { lte: new Date(claimedAt.getTime() - DAY_MS) } },
    ],
  });
  const paths = revalidatePath.mock.calls.map((c) => c.arguments[0]);
  assert.ok(paths.includes("/admin"));
  assert.ok(paths.includes("/admin/payments"));
});

test("a second reminder inside 24 hours is refused without claiming or sending", async () => {
  attachedGate({ lastReminderAt: new Date(Date.now() - 2 * 60 * 60 * 1000), reminderCount: 1 });

  const state = await remind();

  assert.equal(state.status, "error");
  assert.equal(state.message, "Already reminded in the last 24 hours. Try again tomorrow.");
  assert.equal(paymentGate.updateMany.mock.callCount(), 0);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("a reminder that loses the claim to a concurrent one sends nothing", async () => {
  paymentGate.updateMany.mock.mockImplementation(async () => ({ count: 0 }));

  const state = await remind();

  assert.equal(state.status, "error");
  assert.match(state.message ?? "", /last 24 hours/);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("a failed send rolls the claim back and says nothing was sent", async () => {
  const previous = new Date(Date.now() - 3 * DAY_MS);
  attachedGate({ lastReminderAt: previous, reminderCount: 2 });
  sesSend.mock.mockImplementation(async () => {
    throw new Error("Throttling");
  });

  const state = await quietly(remind);

  assert.equal(state.status, "error");
  assert.equal(state.message, "Could not send the email, so nothing was sent. Try again.");
  assert.equal(paymentGate.updateMany.mock.callCount(), 2);
  const claimedAt = argsOf(paymentGate.updateMany, 0).data.lastReminderAt as Date;
  const rollback = argsOf(paymentGate.updateMany, 1);
  // Only this request's claim, back to the reminder before it.
  assert.deepEqual(rollback.where, { id: "gate-1", lastReminderAt: claimedAt });
  assert.deepEqual(rollback.data, { lastReminderAt: previous, reminderCount: { decrement: 1 } });
  assert.equal(revalidatePath.mock.callCount(), 0);
});

test("with SES not configured the claim is rolled back with a clear error", async () => {
  delete process.env.NOTIFY_FROM_EMAIL;

  const state = await quietly(remind);

  assert.equal(state.status, "error");
  assert.equal(
    state.message,
    "Email is not set up (NOTIFY_FROM_EMAIL and AWS_REGION), so nothing was sent.",
  );
  assert.equal(paymentGate.updateMany.mock.callCount(), 2);
  assert.deepEqual(argsOf(paymentGate.updateMany, 1).data, {
    lastReminderAt: null,
    reminderCount: { decrement: 1 },
  });
  assert.equal(sesSend.mock.callCount(), 0);
});

test("with no active client user the claim is rolled back", async () => {
  clientUser.findMany.mock.mockImplementation(async () => []);

  const state = await remind();

  assert.equal(state.status, "error");
  assert.match(state.message ?? "", /No client user with an active account/);
  assert.equal(paymentGate.updateMany.mock.callCount(), 2);
});

test("only an attached invoice with a Stripe link can be reminded", async () => {
  for (const overrides of [{ status: "PAID" }, { status: "PENDING" }, { stripeUrl: null }]) {
    attachedGate(overrides);
    const state = await remind();
    assert.equal(state.status, "error");
    assert.equal(state.message, "Only an attached invoice with a Stripe link can be reminded.");
  }
  assert.equal(paymentGate.updateMany.mock.callCount(), 0);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("non-admins cannot send reminders or nudges", async () => {
  getAdminUser.mock.mockImplementation(async () => null);

  assert.equal((await remind()).status, "error");
  assert.equal((await nudge()).status, "error");
  assert.equal(paymentGate.findFirst.mock.callCount(), 0);
  assert.equal(milestone.findFirst.mock.callCount(), 0);
});

// ── Nudge (milestones) ───────────────────────────────────────────────────────

test("nudge claims the slot on a milestone in review, then emails the client", async () => {
  let claimsBeforeSend = -1;
  sesSend.mock.mockImplementation(async () => {
    claimsBeforeSend = executeRaw.mock.callCount();
    return {};
  });
  const before = Date.now();

  const state = await nudge();

  assert.deepEqual(state, { status: "success", message: "Nudge sent." });
  assert.equal(claimsBeforeSend, 1);
  assert.equal(sesSend.mock.callCount(), 1);
  assert.equal(executeRaw.mock.callCount(), 1);
  const claim = rawStatement();
  assert.equal(
    claim.sql,
    'UPDATE "milestones" SET "lastReminderAt" = ?::timestamp, "reminderCount" = "reminderCount" + 1 ' +
      'WHERE "id" = ? AND "clientRelationshipId" = ? AND "status" = \'READY_FOR_REVIEW\' ' +
      'AND "approvalRequired" = true ' +
      'AND ("lastReminderAt" IS NULL OR "lastReminderAt" <= ?::timestamp)',
  );
  const [claimedAt, id, relationshipId, cutoff] = claim.values as [Date, string, string, Date];
  assert.ok(claimedAt.getTime() >= before);
  assert.equal(id, "ms-1");
  assert.equal(relationshipId, REL_ID);
  assert.equal(cutoff.getTime(), claimedAt.getTime() - DAY_MS);
  const paths = revalidatePath.mock.calls.map((c) => c.arguments[0]);
  assert.ok(paths.includes("/admin/relationships/rel-1/projects/proj-1/milestones/ms-1"));
});

test("a nudge never writes the milestone through Prisma, so updatedAt stays put", async () => {
  // `Milestone.updatedAt` is the edit form's concurrency token and Prisma's
  // `@updatedAt` bumps it on every model write. Neither the claim nor the
  // rollback may go through the model, or name the column.
  sesSend.mock.mockImplementation(async () => {
    throw new Error("MessageRejected");
  });

  await quietly(nudge);

  assert.equal(milestone.updateMany.mock.callCount(), 0);
  assert.equal(executeRaw.mock.callCount(), 2);
  for (const call of [0, 1]) assert.doesNotMatch(rawStatement(call).sql, /updatedAt/);
});

test("a second nudge inside 24 hours is refused without sending", async () => {
  milestoneInReview({ lastReminderAt: new Date(Date.now() - 60 * 1000), reminderCount: 1 });

  const state = await nudge();

  assert.equal(state.message, "Already nudged in the last 24 hours. Try again tomorrow.");
  assert.equal(executeRaw.mock.callCount(), 0);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("a nudge that loses the claim to a concurrent one sends nothing", async () => {
  executeRaw.mock.mockImplementation(async () => 0);

  const state = await nudge();

  assert.equal(state.message, "Already nudged in the last 24 hours. Try again tomorrow.");
  assert.equal(executeRaw.mock.callCount(), 1);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("a failed nudge is rolled back to the reminder before it", async () => {
  const previous = new Date(Date.now() - 3 * DAY_MS);
  milestoneInReview({ lastReminderAt: previous, reminderCount: 2 });
  sesSend.mock.mockImplementation(async () => {
    throw new Error("MessageRejected");
  });

  const state = await quietly(nudge);

  assert.equal(state.status, "error");
  assert.equal(executeRaw.mock.callCount(), 2);
  const claimedAt = rawStatement(0).values[0] as Date;
  const rollback = rawStatement(1);
  assert.equal(
    rollback.sql,
    'UPDATE "milestones" SET "lastReminderAt" = ?::timestamp, "reminderCount" = "reminderCount" - 1 ' +
      'WHERE "id" = ? AND "lastReminderAt" = ?::timestamp',
  );
  // Only this request's claim (matched on its own timestamp).
  assert.deepEqual(rollback.values, [previous, "ms-1", claimedAt]);
  assert.equal(revalidatePath.mock.callCount(), 0);
});

test("a first nudge that fails is rolled back to no reminder", async () => {
  delete process.env.NOTIFY_FROM_EMAIL;

  const state = await quietly(nudge);

  assert.equal(
    state.message,
    "Email is not set up (NOTIFY_FROM_EMAIL and AWS_REGION), so nothing was sent.",
  );
  assert.equal(rawStatement(1).values[0], null);
});

test("only a milestone waiting on approval can be nudged", async () => {
  for (const overrides of [{ status: "IN_PROGRESS" }, { approvalRequired: false }]) {
    milestoneInReview(overrides);
    const state = await nudge();
    assert.equal(state.message, "Only a milestone waiting on the client's approval can be nudged.");
  }
  assert.equal(executeRaw.mock.callCount(), 0);
});
