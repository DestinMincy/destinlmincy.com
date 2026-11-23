import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";

import { mockPackage } from "@/__tests__/helpers/mock-package";
import { prisma } from "@/lib/db/client";
import { updateMilestone } from "@/lib/milestones/queries";

/**
 * The milestone nudge claim against the real database (Unit 17 R9).
 *
 * The claim and its rollback are raw SQL so they leave `Milestone.updatedAt`
 * alone: it is the edit form's concurrency token. These tests check that, and
 * that the raw claim is still atomic and still enforces the 24-hour rule.
 *
 * SES is stubbed, so no email leaves this process. `NOTIFY_FROM_EMAIL` and
 * `AWS_REGION` are set for this file only, so the send path runs up to the stub.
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
mockPackage("@aws-sdk/client-sesv2", { SESv2Client, SendEmailCommand });

type Claims = typeof import("./reminder-claims");
let nudgeMilestone: Claims["nudgeMilestone"];

const slugPrefix = `unit17-nudge-${Date.now()}`;
const DAY_MS = 24 * 60 * 60 * 1000;
const ENV_KEYS = ["NOTIFY_FROM_EMAIL", "AWS_REGION"];
const savedEnv: Record<string, string | undefined> = {};

before(async () => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.NOTIFY_FROM_EMAIL = "notifications@test.example";
  process.env.AWS_REGION = "us-east-1";
  ({ nudgeMilestone } = await import("./reminder-claims"));
});

beforeEach(() => {
  sesSend.mock.resetCalls();
  sesSend.mock.mockImplementation(async () => ({}));
});

after(async () => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  await prisma.clientRelationship.deleteMany({
    where: { slug: { startsWith: slugPrefix } },
  });
  await prisma.$disconnect();
});

async function milestoneInReview(
  suffix: string,
  reminders: { lastReminderAt?: Date; reminderCount?: number } = {},
) {
  const relationship = await prisma.clientRelationship.create({
    data: { name: `Nudge ${suffix}`, slug: `${slugPrefix}-${suffix}` },
  });
  const project = await prisma.project.create({
    data: { clientRelationshipId: relationship.id, name: "Order system" },
  });
  await prisma.clientUser.create({
    data: {
      clientRelationshipId: relationship.id,
      clerkUserId: `user_${slugPrefix}_${suffix}`,
      email: `client-${suffix}@test.example`,
      name: "Sam Ridley",
      status: "ACTIVE",
    },
  });
  const milestone = await prisma.milestone.create({
    data: {
      clientRelationshipId: relationship.id,
      projectId: project.id,
      number: 1,
      title: "Order dashboard",
      status: "READY_FOR_REVIEW",
      approvalRequired: true,
      readyForReviewAt: new Date(Date.now() - 5 * DAY_MS),
      ...reminders,
    },
  });
  return { relationship, project, milestone };
}

test("a nudge leaves updatedAt alone, so an edit form opened before it still saves", async () => {
  const { relationship, project, milestone } = await milestoneInReview("token");
  // The admin opens the edit form: this is its concurrency token.
  const token = milestone.updatedAt;

  const now = new Date();
  const result = await nudgeMilestone(relationship.id, milestone.id, now);

  assert.equal(result.status, "sent");
  assert.equal(sesSend.mock.callCount(), 1);
  const nudged = await prisma.milestone.findUniqueOrThrow({ where: { id: milestone.id } });
  assert.equal(nudged.reminderCount, 1);
  assert.equal(nudged.lastReminderAt?.getTime(), now.getTime());
  assert.equal(nudged.updatedAt.getTime(), token.getTime(), "a nudge must not bump updatedAt");

  const saved = await updateMilestone(
    milestone.id,
    relationship.id,
    { title: "Order dashboard v2" },
    { projectId: project.id, expectedUpdatedAt: token },
  );
  assert.deepEqual(saved, { status: "saved", id: milestone.id });
});

test("two concurrent nudges email once, and a third inside 24 hours is refused", async () => {
  const { relationship, milestone } = await milestoneInReview("race");

  const results = await Promise.all([
    nudgeMilestone(relationship.id, milestone.id),
    nudgeMilestone(relationship.id, milestone.id),
  ]);

  assert.deepEqual(results.map((r) => r.status).sort(), ["cooling-down", "sent"]);
  assert.equal(sesSend.mock.callCount(), 1);

  const third = await nudgeMilestone(relationship.id, milestone.id);
  assert.equal(third.status, "cooling-down");
  assert.equal(sesSend.mock.callCount(), 1);

  const stored = await prisma.milestone.findUniqueOrThrow({ where: { id: milestone.id } });
  assert.equal(stored.reminderCount, 1);
  assert.equal(stored.updatedAt.getTime(), milestone.updatedAt.getTime());
});

test("a nudge is allowed again once the last one is 24 hours old", async () => {
  const previous = new Date(Date.now() - DAY_MS - 60 * 1000);
  const { relationship, milestone } = await milestoneInReview("again", {
    lastReminderAt: previous,
    reminderCount: 1,
  });

  const result = await nudgeMilestone(relationship.id, milestone.id);

  assert.equal(result.status, "sent");
  const stored = await prisma.milestone.findUniqueOrThrow({ where: { id: milestone.id } });
  assert.equal(stored.reminderCount, 2);
  assert.ok((stored.lastReminderAt?.getTime() ?? 0) > previous.getTime());
});

test("a nudge that sends nothing is rolled back, without touching updatedAt", async () => {
  const previous = new Date(Date.now() - 3 * DAY_MS);
  const { relationship, milestone } = await milestoneInReview("rollback", {
    lastReminderAt: previous,
    reminderCount: 2,
  });
  sesSend.mock.mockImplementation(async () => {
    throw new Error("MessageRejected");
  });
  const error = mock.method(console, "error", () => undefined);

  let result: Awaited<ReturnType<Claims["nudgeMilestone"]>>;
  try {
    result = await nudgeMilestone(relationship.id, milestone.id);
  } finally {
    error.mock.restore();
  }

  assert.deepEqual(result, { status: "not-sent", reason: "failed" });
  const stored = await prisma.milestone.findUniqueOrThrow({ where: { id: milestone.id } });
  assert.equal(stored.lastReminderAt?.getTime(), previous.getTime());
  assert.equal(stored.reminderCount, 2);
  assert.equal(stored.updatedAt.getTime(), milestone.updatedAt.getTime());

  // The first reminder of a cycle rolls back to "never reminded".
  const first = await milestoneInReview("rollback-first");
  const errorAgain = mock.method(console, "error", () => undefined);
  try {
    await nudgeMilestone(first.relationship.id, first.milestone.id);
  } finally {
    errorAgain.mock.restore();
  }
  const restored = await prisma.milestone.findUniqueOrThrow({ where: { id: first.milestone.id } });
  assert.equal(restored.lastReminderAt, null);
  assert.equal(restored.reminderCount, 0);
});

test("a milestone that left review, or no longer needs approval, is not claimed", async () => {
  const { relationship, milestone } = await milestoneInReview("left");
  await prisma.milestone.update({
    where: { id: milestone.id },
    data: { approvalRequired: false },
  });

  const result = await nudgeMilestone(relationship.id, milestone.id);

  assert.equal(result.status, "not-waiting");
  assert.equal(sesSend.mock.callCount(), 0);
  const stored = await prisma.milestone.findUniqueOrThrow({ where: { id: milestone.id } });
  assert.equal(stored.reminderCount, 0);
});
