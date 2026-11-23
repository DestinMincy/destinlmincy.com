import "dotenv/config";

import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db/client";
import { getPortalProjectDetail } from "@/lib/portal/queries";
import {
  addMilestoneApproval,
  createMilestone,
  createProjectDeliverable,
  deleteMilestone,
  updateMilestone,
} from "./queries";

const slugPrefix = `factory002-milestones-${Date.now()}`;

after(async () => {
  // Deliverables restrict the delete of their milestone, so they go first.
  await prisma.deliverable.deleteMany({
    where: { clientRelationship: { slug: { startsWith: slugPrefix } } },
  });
  await prisma.clientRelationship.deleteMany({
    where: { slug: { startsWith: slugPrefix } },
  });
  await prisma.$disconnect();
});

async function fixture(suffix: string) {
  const relationship = await prisma.clientRelationship.create({
    data: { name: `Milestones ${suffix}`, slug: `${slugPrefix}-${suffix}` },
  });
  const [projectA, projectB] = await Promise.all([
    prisma.project.create({
      data: { clientRelationshipId: relationship.id, name: "Project A" },
    }),
    prisma.project.create({
      data: { clientRelationshipId: relationship.id, name: "Project B" },
    }),
  ]);
  const [gateForA, gateForB, relationshipGate] = await Promise.all([
    prisma.paymentGate.create({
      data: { clientRelationshipId: relationship.id, projectId: projectA.id, label: "A deposit" },
    }),
    prisma.paymentGate.create({
      data: { clientRelationshipId: relationship.id, projectId: projectB.id, label: "B deposit" },
    }),
    prisma.paymentGate.create({
      data: { clientRelationshipId: relationship.id, label: "Retainer" },
    }),
  ]);
  return { relationship, projectA, projectB, gateForA, gateForB, relationshipGate };
}

test("milestone create rejects a payment gate outside the relationship or project", async () => {
  const mine = await fixture("create");
  const other = await fixture("create-other");

  const otherRelationship = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Cross relationship",
    paymentDependencyId: other.gateForA.id,
  });
  assert.deepEqual(otherRelationship, { status: "payment-dependency-invalid" });

  const otherProject = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Cross project",
    paymentDependencyId: mine.gateForB.id,
  });
  assert.deepEqual(otherProject, { status: "payment-dependency-invalid" });

  assert.equal(
    await prisma.milestone.count({ where: { clientRelationshipId: mine.relationship.id } }),
    0,
    "a rejected dependency must not create a milestone",
  );

  const sameProject = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Same project",
    paymentDependencyId: mine.gateForA.id,
  });
  assert.equal(sameProject.status, "saved");

  const relationshipLevel = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Relationship-level gate",
    paymentDependencyId: mine.relationshipGate.id,
  });
  assert.equal(relationshipLevel.status, "saved");
});

test("milestone update rejects an out-of-scope gate and a stale token", async () => {
  const mine = await fixture("update");
  const other = await fixture("update-other");

  const created = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Design review",
  });
  assert.equal(created.status, "saved");
  if (created.status !== "saved") return;

  const loaded = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });

  for (const gateId of [other.gateForA.id, mine.gateForB.id]) {
    const rejected = await updateMilestone(
      created.id,
      mine.relationship.id,
      { paymentDependencyId: gateId },
      { projectId: mine.projectA.id, expectedUpdatedAt: loaded.updatedAt },
    );
    assert.deepEqual(rejected, { status: "payment-dependency-invalid" });
  }

  // Two admins open the same edit page with the same token.
  const first = await updateMilestone(
    created.id,
    mine.relationship.id,
    { title: "Design review (first admin)", paymentDependencyId: mine.gateForA.id },
    { projectId: mine.projectA.id, expectedUpdatedAt: loaded.updatedAt },
  );
  assert.equal(first.status, "saved");

  const second = await updateMilestone(
    created.id,
    mine.relationship.id,
    { title: "Design review (second admin)", paymentDependencyId: null },
    { projectId: mine.projectA.id, expectedUpdatedAt: loaded.updatedAt },
  );
  assert.deepEqual(second, { status: "stale" });

  const stored = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(stored.title, "Design review (first admin)");
  assert.equal(stored.paymentDependencyId, mine.gateForA.id);
});

test("milestone update scoped to a project does not touch another project's milestone", async () => {
  const mine = await fixture("scope");
  const created = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectB.id,
    title: "Project B milestone",
  });
  assert.equal(created.status, "saved");
  if (created.status !== "saved") return;

  const result = await updateMilestone(
    created.id,
    mine.relationship.id,
    { title: "Renamed through project A" },
    { projectId: mine.projectA.id },
  );

  assert.deepEqual(result, { status: "milestone-missing" });
});

test("entering READY_FOR_REVIEW stamps readyForReviewAt and starts a fresh reminder round", async () => {
  const mine = await fixture("review-round");
  const created = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Order dashboard",
    status: "IN_PROGRESS",
    approvalRequired: true,
  });
  assert.equal(created.status, "saved");
  if (created.status !== "saved") return;

  const fresh = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(fresh.readyForReviewAt, null);

  const entered = await updateMilestone(created.id, mine.relationship.id, {
    status: "READY_FOR_REVIEW",
  });
  assert.equal(entered.status, "saved");
  const firstRound = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });
  assert.ok(firstRound.readyForReviewAt, "entering review must stamp readyForReviewAt");

  // A reminder was sent during this round.
  await prisma.milestone.update({
    where: { id: created.id },
    data: { lastReminderAt: new Date(), reminderCount: 2 },
  });

  // Saving again while still in review does not move the wait or the reminders.
  await updateMilestone(created.id, mine.relationship.id, {
    status: "READY_FOR_REVIEW",
    title: "Order dashboard v1",
  });
  const unchanged = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(unchanged.readyForReviewAt?.getTime(), firstRound.readyForReviewAt?.getTime());
  assert.equal(unchanged.reminderCount, 2);

  // Changes requested sends it back; re-entering review starts a new round.
  await updateMilestone(created.id, mine.relationship.id, { status: "IN_PROGRESS" });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await updateMilestone(created.id, mine.relationship.id, { status: "READY_FOR_REVIEW" });
  const secondRound = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });
  assert.ok(
    (secondRound.readyForReviewAt?.getTime() ?? 0) > (firstRound.readyForReviewAt?.getTime() ?? 0),
  );
  assert.equal(secondRound.lastReminderAt, null);
  assert.equal(secondRound.reminderCount, 0);

  const createdInReview = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Born in review",
    status: "READY_FOR_REVIEW",
  });
  assert.equal(createdInReview.status, "saved");
  if (createdInReview.status !== "saved") return;
  const born = await prisma.milestone.findUniqueOrThrow({ where: { id: createdInReview.id } });
  assert.ok(born.readyForReviewAt);
});

test("switching approval on in review is reported for that cycle, not after a reminder", async () => {
  const mine = await fixture("approval-on");
  const created = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    title: "Order dashboard",
    status: "IN_PROGRESS",
  });
  assert.equal(created.status, "saved");
  if (created.status !== "saved") return;

  // Entering review without approval: nothing to report (and no email).
  const entered = await updateMilestone(created.id, mine.relationship.id, {
    status: "READY_FOR_REVIEW",
  });
  assert.deepEqual(entered, { status: "saved", id: created.id });
  const inReview = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });
  assert.ok(inReview.readyForReviewAt);

  // Switching approval on while it stays in review is reported, with the
  // cycle it belongs to, and does not start a new cycle.
  const switchedOn = await updateMilestone(
    created.id,
    mine.relationship.id,
    { status: "READY_FOR_REVIEW", approvalRequired: true },
    { projectId: mine.projectA.id, expectedUpdatedAt: inReview.updatedAt },
  );
  assert.equal(switchedOn.status, "saved");
  if (switchedOn.status !== "saved") return;
  assert.equal(
    switchedOn.approvalSwitchedOnInReview?.readyForReviewAt?.getTime(),
    inReview.readyForReviewAt.getTime(),
  );
  const asked = await prisma.milestone.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(asked.approvalRequired, true);
  assert.equal(asked.readyForReviewAt?.getTime(), inReview.readyForReviewAt.getTime());

  // Saving again with approval still on reports nothing.
  const again = await updateMilestone(created.id, mine.relationship.id, {
    status: "READY_FOR_REVIEW",
    approvalRequired: true,
  });
  assert.deepEqual(again, { status: "saved", id: created.id });

  // After a reminder in this cycle, off and on again reports nothing: the
  // client has already been emailed about this review.
  await prisma.milestone.update({
    where: { id: created.id },
    data: { lastReminderAt: new Date(), reminderCount: 1 },
  });
  await updateMilestone(created.id, mine.relationship.id, { approvalRequired: false });
  const backOn = await updateMilestone(created.id, mine.relationship.id, {
    approvalRequired: true,
  });
  assert.deepEqual(backOn, { status: "saved", id: created.id });

  // Entering review with approval switched on in the same save is the
  // ordinary "entered review" case, not this one.
  await updateMilestone(created.id, mine.relationship.id, {
    status: "IN_PROGRESS",
    approvalRequired: false,
  });
  const reentered = await updateMilestone(created.id, mine.relationship.id, {
    status: "READY_FOR_REVIEW",
    approvalRequired: true,
  });
  assert.deepEqual(reentered, { status: "saved", id: created.id });
});

// ── Milestone numbers ────────────────────────────────────────────────────────

async function createNumbered(relationshipId: string, projectId: string, title: string) {
  const result = await createMilestone({ clientRelationshipId: relationshipId, projectId, title });
  assert.equal(result.status, "saved");
  if (result.status !== "saved") throw new Error("milestone was not saved");
  const { number } = await prisma.milestone.findUniqueOrThrow({
    where: { id: result.id },
    select: { number: true },
  });
  return { id: result.id, number };
}

test("milestones are numbered per project and a removed number is not handed out again", async () => {
  const { relationship, projectA, projectB } = await fixture("numbers");

  const first = await createNumbered(relationship.id, projectA.id, "One");
  const second = await createNumbered(relationship.id, projectA.id, "Two");
  const third = await createNumbered(relationship.id, projectA.id, "Three");
  assert.deepEqual([first.number, second.number, third.number], [1, 2, 3]);

  // Another project in the same relationship starts from 1.
  const other = await createNumbered(relationship.id, projectB.id, "Other one");
  assert.equal(other.number, 1);

  // Removing the middle one leaves 1 and 3 as they were; the next is 4.
  await prisma.milestone.delete({ where: { id: second.id } });
  const fourth = await createNumbered(relationship.id, projectA.id, "Four");
  assert.equal(fourth.number, 4);

  const remaining = await prisma.milestone.findMany({
    where: { projectId: projectA.id },
    orderBy: { number: "asc" },
    select: { number: true },
  });
  assert.deepEqual(remaining.map((m) => m.number), [1, 3, 4]);

  // The database refuses a duplicate number within a project.
  await assert.rejects(
    prisma.milestone.create({
      data: {
        clientRelationshipId: relationship.id,
        projectId: projectA.id,
        number: 3,
        title: "Duplicate",
      },
    }),
  );
});

// ── Deliverables (A14) ───────────────────────────────────────────────────────

test("a deliverable stores its type and visibility and stays inside its project", async () => {
  const mine = await fixture("deliverable");
  const other = await fixture("deliverable-other");
  const inB = await createMilestone({
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectB.id,
    title: "Project B milestone",
  });
  assert.equal(inB.status, "saved");
  if (inB.status !== "saved") return;

  const base = {
    clientRelationshipId: mine.relationship.id,
    projectId: mine.projectA.id,
    label: "Walkthrough",
    url: "https://example.com/walkthrough",
    type: "VIDEO",
    visibility: "ADMIN_ONLY",
  } as const;

  // A milestone of another project in the same relationship.
  assert.deepEqual(
    await createProjectDeliverable({ ...base, milestoneId: inB.id }),
    { status: "milestone-missing" },
  );
  // A project of another relationship.
  assert.deepEqual(
    await createProjectDeliverable({ ...base, projectId: other.projectA.id, milestoneId: null }),
    { status: "project-missing" },
  );
  assert.equal(
    await prisma.deliverable.count({ where: { clientRelationshipId: mine.relationship.id } }),
    0,
  );

  const saved = await createProjectDeliverable({ ...base, milestoneId: null });
  assert.equal(saved.status, "saved");
  if (saved.status !== "saved") return;

  const stored = await prisma.deliverable.findUniqueOrThrow({ where: { id: saved.id } });
  assert.equal(stored.type, "VIDEO");
  assert.equal(stored.visibility, "ADMIN_ONLY");
  assert.equal(stored.projectId, mine.projectA.id);
  assert.equal(stored.milestoneId, null);
});

// ── Approval eligibility and transitions (Unit 11) ───────────────────────────

async function reviewableMilestone(
  suffix: string,
  overrides: { status?: "PLANNED" | "READY_FOR_REVIEW" | "APPROVED" | "COMPLETE"; approvalRequired?: boolean } = {},
) {
  const { relationship, projectA, projectB } = await fixture(suffix);
  const milestone = await prisma.milestone.create({
    data: {
      clientRelationshipId: relationship.id,
      projectId: projectA.id,
      number: 1,
      title: "Design review",
      status: overrides.status ?? "READY_FOR_REVIEW",
      approvalRequired: overrides.approvalRequired ?? true,
    },
  });
  return { relationship, projectA, projectB, milestone };
}

const ACTOR = { actorClerkUserId: "user_client_1", actorName: "Dana Client" };

test("approving a milestone up for review records history and moves it to APPROVED", async () => {
  const { relationship, milestone } = await reviewableMilestone("approve");

  const result = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "APPROVED",
    ...ACTOR,
  });

  assert.deepEqual(result, { status: "recorded", milestoneStatus: "APPROVED" });

  const stored = await prisma.milestone.findUniqueOrThrow({
    where: { id: milestone.id },
  });
  assert.equal(stored.status, "APPROVED");

  const approvals = await prisma.milestoneApproval.findMany({
    where: { milestoneId: milestone.id },
  });
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0]!.action, "APPROVED");
  assert.equal(approvals[0]!.actorClerkUserId, "user_client_1");
  assert.equal(approvals[0]!.actorName, "Dana Client");
  assert.ok(approvals[0]!.createdAt instanceof Date);
});

test("an archived project is gone from the portal and its milestones cannot be reviewed", async () => {
  const { relationship, projectA, milestone } = await reviewableMilestone("archived");

  const visible = await getPortalProjectDetail(projectA.id, relationship.id);
  assert.equal(visible?.id, projectA.id);
  assert.equal(visible?.milestones.length, 1);

  await prisma.project.update({
    where: { id: projectA.id },
    data: { status: "ARCHIVED" },
  });

  assert.equal(await getPortalProjectDetail(projectA.id, relationship.id), null);

  const result = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "APPROVED",
    ...ACTOR,
  });
  assert.deepEqual(result, { status: "milestone-missing" });
  assert.equal(
    await prisma.milestoneApproval.count({ where: { milestoneId: milestone.id } }),
    0,
  );
  const stored = await prisma.milestone.findUniqueOrThrow({ where: { id: milestone.id } });
  assert.equal(stored.status, "READY_FOR_REVIEW", "the status must not change");
});

test("requesting changes sends the milestone back to IN_PROGRESS with its note", async () => {
  const { relationship, milestone } = await reviewableMilestone("changes");

  const result = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "CHANGES_REQUESTED",
    note: "The header copy is wrong",
    ...ACTOR,
  });

  assert.deepEqual(result, {
    status: "recorded",
    milestoneStatus: "IN_PROGRESS",
  });

  const stored = await prisma.milestone.findUniqueOrThrow({
    where: { id: milestone.id },
  });
  assert.equal(stored.status, "IN_PROGRESS");

  const approvals = await prisma.milestoneApproval.findMany({
    where: { milestoneId: milestone.id },
  });
  assert.equal(approvals[0]!.note, "The header copy is wrong");
});

test("a milestone that does not require approval cannot be approved", async () => {
  const { relationship, milestone } = await reviewableMilestone("notrequired", {
    approvalRequired: false,
  });

  const result = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "APPROVED",
    ...ACTOR,
  });

  assert.deepEqual(result, { status: "approval-not-required" });
  const approvals = await prisma.milestoneApproval.count({
    where: { milestoneId: milestone.id },
  });
  assert.equal(approvals, 0, "no history row may be written for a refusal");
});

test("a milestone not yet up for review cannot be approved", async () => {
  const { relationship, milestone } = await reviewableMilestone("planned", {
    status: "PLANNED",
  });

  const result = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "APPROVED",
    ...ACTOR,
  });

  assert.deepEqual(result, {
    status: "not-reviewable",
    milestoneStatus: "PLANNED",
  });
  const stored = await prisma.milestone.findUniqueOrThrow({
    where: { id: milestone.id },
  });
  assert.equal(stored.status, "PLANNED", "the status must not change");
});

test("a repeated approval is rejected and records no second row", async () => {
  const { relationship, milestone } = await reviewableMilestone("repeat");

  const first = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "APPROVED",
    ...ACTOR,
  });
  assert.equal(first.status, "recorded");

  const second = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "APPROVED",
    ...ACTOR,
  });

  assert.deepEqual(second, {
    status: "not-reviewable",
    milestoneStatus: "APPROVED",
  });
  const approvals = await prisma.milestoneApproval.count({
    where: { milestoneId: milestone.id },
  });
  assert.equal(approvals, 1, "the first decision stands; the replay is dropped");
});

test("two concurrent decisions on one review round apply exactly one", async () => {
  const { relationship, milestone } = await reviewableMilestone("race");

  const results = await Promise.all([
    addMilestoneApproval({
      milestoneId: milestone.id,
      clientRelationshipId: relationship.id,
      action: "APPROVED",
      ...ACTOR,
    }),
    addMilestoneApproval({
      milestoneId: milestone.id,
      clientRelationshipId: relationship.id,
      action: "CHANGES_REQUESTED",
      note: "Hold on",
      ...ACTOR,
    }),
  ]);

  const recorded = results.filter((r) => r.status === "recorded");
  assert.equal(recorded.length, 1, "only one decision may be applied");

  const approvals = await prisma.milestoneApproval.count({
    where: { milestoneId: milestone.id },
  });
  assert.equal(approvals, 1);
});

test("a milestone in another project is not reachable when a project is given", async () => {
  const { relationship, projectB, milestone } =
    await reviewableMilestone("approval-scope");

  const result = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    // The milestone belongs to project A.
    projectId: projectB.id,
    action: "APPROVED",
    ...ACTOR,
  });

  assert.deepEqual(result, { status: "milestone-missing" });
});

test("a milestone in another relationship is not reachable", async () => {
  const { milestone } = await reviewableMilestone("tenant");
  const other = await fixture("tenant-other");

  const result = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: other.relationship.id,
    action: "APPROVED",
    ...ACTOR,
  });

  assert.deepEqual(result, { status: "milestone-missing" });
});

// ── Delete milestone (A12) ───────────────────────────────────────────────────

test("deleting a milestone removes its deliverables and leaves the other numbers alone", async () => {
  const { relationship, projectA, projectB } = await fixture("delete");
  const other = await fixture("delete-other");

  const one = await createNumbered(relationship.id, projectA.id, "One");
  const two = await createNumbered(relationship.id, projectA.id, "Two");
  const three = await createNumbered(relationship.id, projectA.id, "Three");

  const [underTwo, projectLevel] = await Promise.all([
    prisma.deliverable.create({
      data: {
        clientRelationshipId: relationship.id,
        projectId: projectA.id,
        milestoneId: two.id,
        label: "Under milestone two",
      },
    }),
    prisma.deliverable.create({
      data: {
        clientRelationshipId: relationship.id,
        projectId: projectA.id,
        label: "Project level",
      },
    }),
  ]);

  // Wrong relationship, then wrong project: nothing is deleted.
  assert.deepEqual(
    await deleteMilestone(two.id, other.relationship.id, other.projectA.id),
    { status: "milestone-missing" },
  );
  assert.deepEqual(
    await deleteMilestone(two.id, relationship.id, projectB.id),
    { status: "milestone-missing" },
  );
  assert.equal(await prisma.milestone.count({ where: { id: two.id } }), 1);
  assert.equal(await prisma.deliverable.count({ where: { id: underTwo.id } }), 1);

  assert.deepEqual(
    await deleteMilestone(two.id, relationship.id, projectA.id),
    { status: "deleted" },
  );

  assert.equal(await prisma.milestone.count({ where: { id: two.id } }), 0);
  assert.equal(await prisma.deliverable.count({ where: { id: underTwo.id } }), 0);
  assert.equal(
    await prisma.deliverable.count({ where: { id: projectLevel.id } }),
    1,
    "a project-level deliverable is not the milestone's",
  );

  const remaining = await prisma.milestone.findMany({
    where: { projectId: projectA.id },
    orderBy: { number: "asc" },
    select: { id: true, number: true },
  });
  assert.deepEqual(remaining, [
    { id: one.id, number: 1 },
    { id: three.id, number: 3 },
  ]);
});

test("a milestone with approval records is not deleted", async () => {
  const { relationship, projectA, milestone } = await reviewableMilestone("delete-approved");
  const deliverable = await prisma.deliverable.create({
    data: {
      clientRelationshipId: relationship.id,
      projectId: projectA.id,
      milestoneId: milestone.id,
      label: "Staging link",
    },
  });
  const decision = await addMilestoneApproval({
    milestoneId: milestone.id,
    clientRelationshipId: relationship.id,
    action: "CHANGES_REQUESTED",
    note: "The header copy is wrong",
    ...ACTOR,
  });
  assert.equal(decision.status, "recorded");

  assert.deepEqual(
    await deleteMilestone(milestone.id, relationship.id, projectA.id),
    { status: "has-approvals" },
  );

  assert.equal(await prisma.milestone.count({ where: { id: milestone.id } }), 1);
  assert.equal(await prisma.deliverable.count({ where: { id: deliverable.id } }), 1);
  assert.equal(
    await prisma.milestoneApproval.count({ where: { milestoneId: milestone.id } }),
    1,
    "the client's record is kept",
  );
});
