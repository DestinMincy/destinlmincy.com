import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";

type AuthResult = { userId: string | null };
type ClerkUser = { firstName: string | null; lastName: string | null } | null;
type Membership = { clientRelationshipId: string } | null;

const auth = mock.fn<() => Promise<AuthResult>>();
const currentUser = mock.fn<() => Promise<ClerkUser>>();
const revalidatePath = mock.fn<(path: string) => void>();
const findClientMembershipByClerkUserId =
  mock.fn<(clerkUserId: string) => Promise<Membership>>();
const addMilestoneApproval =
  mock.fn<(input: Record<string, unknown>) => Promise<unknown>>();

neutraliseServerOnly();
mockPackage("@clerk/nextjs/server", { auth, currentUser });
mockPackage("next/cache", { revalidatePath });
mock.module("@/lib/auth/client-membership", {
  namedExports: { findClientMembershipByClerkUserId },
});
mock.module("@/lib/milestones/queries", {
  namedExports: { addMilestoneApproval },
});
// Unit 17 R9: the admin emails. The queued task is run right away here so
// the test can see which event fired with what.
const notifyAdminOfMilestoneDecision =
  mock.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ status: "sent", sent: 1 }));
const queueNotification = mock.fn((_label: string, task: () => Promise<unknown>) => {
  void task();
});
mock.module("@/lib/notifications/events", {
  namedExports: { notifyAdminOfMilestoneDecision },
});
mock.module("@/lib/notifications/dispatch", { namedExports: { queueNotification } });

type Actions = typeof import("@/lib/portal/actions");

let approveMilestoneAction: Actions["approveMilestoneAction"];
let requestMilestoneChangesAction: Actions["requestMilestoneChangesAction"];

/** Signed in, and a member of the relationship under test. */
function signedInMember(relationshipId = "rel-1") {
  auth.mock.mockImplementation(async () => ({ userId: "user_abc" }));
  currentUser.mock.mockImplementation(async () => ({
    firstName: "Dana",
    lastName: "Client",
  }));
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => ({
    clientRelationshipId: relationshipId,
  }));
}

function recordedInput(call = 0): Record<string, unknown> {
  return addMilestoneApproval.mock.calls[call].arguments[0];
}

before(async () => {
  ({ approveMilestoneAction, requestMilestoneChangesAction } = await import(
    "@/lib/portal/actions"
  ));
});

beforeEach(() => {
  for (const fn of [
    auth,
    currentUser,
    revalidatePath,
    findClientMembershipByClerkUserId,
    addMilestoneApproval,
    notifyAdminOfMilestoneDecision,
    queueNotification,
  ]) {
    fn.mock.resetCalls();
  }
  auth.mock.mockImplementation(async () => ({ userId: null }));
  currentUser.mock.mockImplementation(async () => null);
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => null);
  // The default is an eligible milestone whose review was recorded.
  addMilestoneApproval.mock.mockImplementation(async () => ({
    status: "recorded",
    milestoneStatus: "APPROVED",
  }));
  revalidatePath.mock.mockImplementation(() => undefined);
});

// ── The module's public surface ──────────────────────────────────────────────

test("only the two actions the portal calls are exported", async () => {
  // Every export of a "use server" module is a public endpoint.
  assert.deepEqual(Object.keys(await import("@/lib/portal/actions")).sort(), [
    "approveMilestoneAction",
    "requestMilestoneChangesAction",
  ]);
});

// ── approveMilestoneAction ───────────────────────────────────────────────────

test("approving requires authentication", async () => {
  assert.deepEqual(await approveMilestoneAction("ms-1"), {
    success: false,
    error: "You must be signed in.",
  });
  assert.equal(addMilestoneApproval.mock.callCount(), 0);
});

test("approving requires a client membership", async () => {
  auth.mock.mockImplementation(async () => ({ userId: "user_abc" }));

  assert.deepEqual(await approveMilestoneAction("ms-1"), {
    success: false,
    error: "You do not have access to this relationship.",
  });
  assert.equal(addMilestoneApproval.mock.callCount(), 0);
});

test("an approval is recorded for the actor, in the membership's relationship", async () => {
  signedInMember("rel-mine");

  assert.deepEqual(await approveMilestoneAction("ms-1"), { success: true });

  assert.equal(addMilestoneApproval.mock.callCount(), 1);
  assert.deepEqual(recordedInput(), {
    milestoneId: "ms-1",
    // From the signed-in membership: the browser sends no relationship id.
    clientRelationshipId: "rel-mine",
    actorClerkUserId: "user_abc",
    actorName: "Dana Client",
    action: "APPROVED",
  });
  assert.deepEqual(findClientMembershipByClerkUserId.mock.calls[0].arguments, ["user_abc"]);
  assert.deepEqual(revalidatePath.mock.calls[0].arguments, ["/portal/projects"]);
});

test("a milestone id that is not a string is refused before any write", async () => {
  signedInMember();

  for (const id of [{ in: ["ms-1"] }, ["ms-1"], 7, null, undefined]) {
    const result = await approveMilestoneAction(id as unknown as string);
    assert.equal(result.success, false);
    const changes = await requestMilestoneChangesAction(id as unknown as string, "Fix it");
    assert.equal(changes.success, false);
  }
  assert.equal(addMilestoneApproval.mock.callCount(), 0);
});

test("the actor name falls back to null when Clerk has no name", async () => {
  signedInMember();
  currentUser.mock.mockImplementation(async () => ({ firstName: null, lastName: null }));

  await approveMilestoneAction("ms-1");

  assert.equal(recordedInput().actorName, null);
});

test("a failed write surfaces a generic error", async () => {
  signedInMember();
  addMilestoneApproval.mock.mockImplementation(async () => {
    throw new Error("db down");
  });
  const errorLog = mock.method(console, "error", () => undefined);

  const result = await approveMilestoneAction("ms-1");

  errorLog.mock.restore();
  assert.deepEqual(result, {
    success: false,
    error: "Something went wrong. Try again.",
  });
  assert.equal(revalidatePath.mock.callCount(), 0);
});

// ── requestMilestoneChangesAction ────────────────────────────────────────────

test("requesting changes requires authentication", async () => {
  assert.deepEqual(await requestMilestoneChangesAction("ms-1", "Please revise"), {
    success: false,
    error: "You must be signed in.",
  });
  assert.equal(addMilestoneApproval.mock.callCount(), 0);
});

test("requesting changes requires a note", async () => {
  signedInMember();

  for (const note of ["", "   \n  ", undefined, { text: "x" }]) {
    assert.deepEqual(
      await requestMilestoneChangesAction("ms-1", note as unknown as string),
      {
        success: false,
        error: "A note explaining the requested changes is required.",
      },
    );
  }
  assert.equal(addMilestoneApproval.mock.callCount(), 0);
});

test("a note over 4,000 characters is refused", async () => {
  signedInMember();

  assert.deepEqual(await requestMilestoneChangesAction("ms-1", "x".repeat(4001)), {
    success: false,
    error: "A note can be 4,000 characters at most.",
  });
  assert.equal(addMilestoneApproval.mock.callCount(), 0);
});

test("a note of exactly 4,000 characters is accepted", async () => {
  signedInMember();

  assert.deepEqual(await requestMilestoneChangesAction("ms-1", ` ${"x".repeat(4000)} `), {
    success: true,
  });
});

test("a change request is recorded with the trimmed note", async () => {
  signedInMember();

  assert.deepEqual(
    await requestMilestoneChangesAction("ms-1", "  The header spacing is off.  "),
    { success: true },
  );

  assert.deepEqual(recordedInput(), {
    milestoneId: "ms-1",
    clientRelationshipId: "rel-1",
    actorClerkUserId: "user_abc",
    actorName: "Dana Client",
    action: "CHANGES_REQUESTED",
    note: "The header spacing is off.",
  });
  assert.equal(revalidatePath.mock.callCount(), 1);
});

// ── Approval eligibility is enforced by the query, surfaced here ─────────────

test("an ineligible milestone is reported instead of looking successful", async () => {
  signedInMember();
  addMilestoneApproval.mock.mockImplementation(async () => ({
    status: "approval-not-required",
  }));

  const result = await approveMilestoneAction("m1");

  assert.equal(result.success, false);
  assert.match(result.error ?? "", /does not need your approval/);
  assert.equal(
    revalidatePath.mock.callCount(),
    0,
    "nothing was written, so nothing needs revalidating",
  );
});

for (const [name, rejection, expected] of [
  [
    "a repeated approval says the milestone is already approved",
    { status: "not-reviewable", milestoneStatus: "APPROVED" },
    /already been approved/,
  ],
  [
    "a stale approval on a milestone sent back for changes is explained",
    { status: "not-reviewable", milestoneStatus: "IN_PROGRESS" },
    /Changes were already requested/,
  ],
  [
    "approving a milestone not yet up for review is refused",
    { status: "not-reviewable", milestoneStatus: "PLANNED" },
    /not up for review yet/,
  ],
  ["a vanished milestone is reported", { status: "milestone-missing" }, /no longer available/],
] as const) {
  test(name, async () => {
    signedInMember();
    addMilestoneApproval.mock.mockImplementation(async () => rejection);

    const result = await approveMilestoneAction("m1");

    assert.equal(result.success, false);
    assert.match(result.error ?? "", expected);
  });
}

test("an ineligible change request reports an error, not success", async () => {
  signedInMember();
  addMilestoneApproval.mock.mockImplementation(async () => ({
    status: "not-reviewable",
    milestoneStatus: "COMPLETE",
  }));

  const result = await requestMilestoneChangesAction("m1", "Please adjust the copy");

  assert.equal(result.success, false);
  assert.match(result.error ?? "", /already complete/);
});

// ── Admin notifications (Unit 17 R9) ─────────────────────────────────────────

test("a recorded approval queues the admin email once, after the write", async () => {
  signedInMember();
  let recordedBeforeQueue = false;
  queueNotification.mock.mockImplementation((_label, task) => {
    recordedBeforeQueue = addMilestoneApproval.mock.callCount() === 1;
    void task();
  });

  assert.deepEqual(await approveMilestoneAction("ms-1"), { success: true });

  assert.equal(recordedBeforeQueue, true);
  assert.equal(notifyAdminOfMilestoneDecision.mock.callCount(), 1);
  assert.deepEqual(notifyAdminOfMilestoneDecision.mock.calls[0]?.arguments, [
    "rel-1",
    "ms-1",
    { action: "APPROVED", actorName: "Dana Client" },
  ]);
});

test("a recorded change request emails the admin with the client's note", async () => {
  signedInMember();
  addMilestoneApproval.mock.mockImplementation(async () => ({
    status: "recorded",
    milestoneStatus: "IN_PROGRESS",
  }));

  await requestMilestoneChangesAction("m1", "  Bigger logo, please  ");

  assert.equal(notifyAdminOfMilestoneDecision.mock.callCount(), 1);
  assert.deepEqual(notifyAdminOfMilestoneDecision.mock.calls[0]?.arguments, [
    "rel-1",
    "m1",
    { action: "CHANGES_REQUESTED", actorName: "Dana Client", note: "Bigger logo, please" },
  ]);
});

test("a decision that was not recorded emails nobody", async () => {
  signedInMember();
  addMilestoneApproval.mock.mockImplementation(async () => ({
    status: "not-reviewable",
    milestoneStatus: "APPROVED",
  }));

  await approveMilestoneAction("ms-1");
  await requestMilestoneChangesAction("ms-1", "Change it");

  assert.equal(queueNotification.mock.callCount(), 0);
  assert.equal(notifyAdminOfMilestoneDecision.mock.callCount(), 0);
});
