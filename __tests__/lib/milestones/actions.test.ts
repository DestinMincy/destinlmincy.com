import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";
import {
  EMPTY_DELIVERABLE_FORM_VALUES,
  EMPTY_MILESTONE_FORM_VALUES,
} from "@/lib/milestones/types";

/**
 * The milestone actions map the scoped write results to form state. The
 * writes themselves are covered by `lib/milestones/queries.integration.test.ts`.
 */
const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();
const createMilestone = mock.fn<(input: unknown) => Promise<unknown>>();
const updateMilestone = mock.fn<(...args: unknown[]) => Promise<unknown>>();
const createProjectDeliverable = mock.fn<(input: unknown) => Promise<unknown>>();
const deleteMilestone = mock.fn<(...args: unknown[]) => Promise<unknown>>();

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", { namedExports: { prisma: {} } });
mock.module("@/lib/milestones/queries", {
  namedExports: { createMilestone, updateMilestone, createProjectDeliverable, deleteMilestone },
});

type Actions = typeof import("@/lib/milestones/actions");

let createMilestoneAction: Actions["createMilestoneAction"];
let updateMilestoneAction: Actions["updateMilestoneAction"];
let createDeliverableAction: Actions["createDeliverableAction"];
let deleteMilestoneAction: Actions["deleteMilestoneAction"];

const DELIVERABLE_IDLE = {
  status: "idle" as const,
  values: EMPTY_DELIVERABLE_FORM_VALUES,
  errors: {},
};

const IDLE = { status: "idle" as const, values: EMPTY_MILESTONE_FORM_VALUES, errors: {} };
const TOKEN = "2026-10-15T12:00:00.000Z";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

before(async () => {
  ({
    createMilestoneAction,
    updateMilestoneAction,
    createDeliverableAction,
    deleteMilestoneAction,
  } =
    await import("@/lib/milestones/actions"));
});

beforeEach(() => {
  for (const fn of [
    getAdminUser,
    revalidatePath,
    redirect,
    createMilestone,
    updateMilestone,
    createProjectDeliverable,
    deleteMilestone,
  ]) {
    fn.mock.resetCalls();
  }
  createProjectDeliverable.mock.mockImplementation(async () => ({
    status: "saved",
    id: "del-1",
  }));
  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  redirect.mock.mockImplementation((_url: string) => {
    throw new Error("REDIRECT");
  });
  createMilestone.mock.mockImplementation(async () => ({ status: "saved", id: "ms-1" }));
  updateMilestone.mock.mockImplementation(async () => ({ status: "saved", id: "ms-1" }));
  deleteMilestone.mock.mockImplementation(async () => ({ status: "deleted" }));
});

test("delete removes the milestone in its relationship and project, then returns to the list", async () => {
  await assert.rejects(
    deleteMilestoneAction("ms-1", "rel-1", "proj-1", {}, new FormData()),
    /REDIRECT/,
  );

  assert.deepEqual(deleteMilestone.mock.calls[0]?.arguments, ["ms-1", "rel-1", "proj-1"]);
  assert.equal(
    redirect.mock.calls[0]?.arguments[0],
    "/admin/relationships/rel-1/projects/proj-1/milestones",
  );
});

test("delete is refused with a reason when the milestone has approval records", async () => {
  deleteMilestone.mock.mockImplementation(async () => ({ status: "has-approvals" }));

  const state = await deleteMilestoneAction("ms-1", "rel-1", "proj-1", {}, new FormData());

  assert.equal(
    state.error,
    "This milestone has approval history from the client, so it cannot be deleted.",
  );
  assert.equal(redirect.mock.callCount(), 0);
});

test("a non-admin cannot delete a milestone", async () => {
  getAdminUser.mock.mockImplementation(async () => null);

  const state = await deleteMilestoneAction("ms-1", "rel-1", "proj-1", {}, new FormData());

  assert.equal(state.error, "You are not authorized to do that.");
  assert.equal(deleteMilestone.mock.callCount(), 0);
});

test("create returns an out-of-scope payment gate as a field error", async () => {
  createMilestone.mock.mockImplementation(async () => ({
    status: "payment-dependency-invalid",
  }));

  const state = await createMilestoneAction(
    "rel-1",
    "proj-1",
    IDLE,
    form({ title: "Launch", paymentDependencyId: "gate-elsewhere" }),
  );

  assert.equal(state.status, "error");
  assert.match(state.errors.paymentDependencyId ?? "", /payment gate from this relationship/);
  assert.equal(state.values.paymentDependencyId, "gate-elsewhere");
  assert.equal(redirect.mock.callCount(), 0);
});

test("update returns an out-of-scope payment gate as a field error", async () => {
  updateMilestone.mock.mockImplementation(async () => ({
    status: "payment-dependency-invalid",
  }));

  const state = await updateMilestoneAction(
    "ms-1",
    "rel-1",
    "proj-1",
    IDLE,
    form({ title: "Launch", paymentDependencyId: "gate-elsewhere", concurrencyToken: TOKEN }),
  );

  assert.equal(state.status, "error");
  assert.ok(state.errors.paymentDependencyId);
});

test("update passes the project scope and the token to the write", async () => {
  await assert.rejects(
    updateMilestoneAction(
      "ms-1",
      "rel-1",
      "proj-1",
      IDLE,
      form({ title: "Launch", concurrencyToken: TOKEN }),
    ),
    /REDIRECT/,
  );

  const [id, relationshipId, , options] = updateMilestone.mock.calls[0]?.arguments ?? [];
  assert.equal(id, "ms-1");
  assert.equal(relationshipId, "rel-1");
  const { projectId, expectedUpdatedAt } = options as {
    projectId: string;
    expectedUpdatedAt: Date;
  };
  assert.equal(projectId, "proj-1");
  assert.equal(expectedUpdatedAt.toISOString(), TOKEN);
});

test("a stale update comes back as a form error", async () => {
  updateMilestone.mock.mockImplementation(async () => ({ status: "stale" }));

  const state = await updateMilestoneAction(
    "ms-1",
    "rel-1",
    "proj-1",
    IDLE,
    form({ title: "Launch", concurrencyToken: TOKEN }),
  );

  assert.equal(state.status, "error");
  assert.match(state.formError ?? "", /changed after you opened it/);
});

test("a deliverable is saved with the chosen type and visibility", async () => {
  await assert.rejects(
    createDeliverableAction(
      "rel-1",
      "proj-1",
      "ms-1",
      DELIVERABLE_IDLE,
      form({
        label: " Walkthrough ",
        type: "VIDEO",
        visibility: "ADMIN_ONLY",
        url: "https://example.com/walkthrough",
      }),
    ),
    /REDIRECT/,
  );

  assert.deepEqual(createProjectDeliverable.mock.calls[0]?.arguments[0], {
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    milestoneId: "ms-1",
    label: "Walkthrough",
    url: "https://example.com/walkthrough",
    type: "VIDEO",
    visibility: "ADMIN_ONLY",
  });
});

test("a deliverable defaults to a link the client can see", async () => {
  await assert.rejects(
    createDeliverableAction(
      "rel-1",
      "proj-1",
      null,
      DELIVERABLE_IDLE,
      form({ label: "Staging" }),
    ),
    /REDIRECT/,
  );

  const input = createProjectDeliverable.mock.calls[0]?.arguments[0] as Record<string, unknown>;
  assert.equal(input.type, "LINK");
  assert.equal(input.visibility, "CLIENT");
  assert.equal(input.url, null);
  assert.equal(input.milestoneId, null);
});

test("a deliverable with an unknown type, visibility or unsafe link is not saved", async () => {
  const state = await createDeliverableAction(
    "rel-1",
    "proj-1",
    null,
    DELIVERABLE_IDLE,
    form({
      label: "Staging",
      type: "UPLOAD",
      visibility: "EVERYONE",
      url: "javascript:alert(1)",
    }),
  );

  assert.equal(state.status, "error");
  assert.ok(state.errors.type);
  assert.ok(state.errors.visibility);
  assert.equal(state.errors.url, "Enter a valid http or https URL.");
  assert.equal(createProjectDeliverable.mock.callCount(), 0);
});

test("a deliverable for a milestone outside the project comes back as a form error", async () => {
  createProjectDeliverable.mock.mockImplementation(async () => ({
    status: "milestone-missing",
  }));

  const state = await createDeliverableAction(
    "rel-1",
    "proj-1",
    "ms-elsewhere",
    DELIVERABLE_IDLE,
    form({ label: "Staging" }),
  );

  assert.equal(state.status, "error");
  assert.equal(state.formError, "That milestone no longer exists.");
  assert.equal(redirect.mock.callCount(), 0);
});

test("a non-admin cannot add a deliverable", async () => {
  getAdminUser.mock.mockImplementation(async () => null);

  const state = await createDeliverableAction(
    "rel-1",
    "proj-1",
    null,
    DELIVERABLE_IDLE,
    form({ label: "Staging" }),
  );

  assert.equal(state.status, "error");
  assert.equal(createProjectDeliverable.mock.callCount(), 0);
});

test("an update without a token is rejected before any write", async () => {
  const state = await updateMilestoneAction(
    "ms-1",
    "rel-1",
    "proj-1",
    IDLE,
    form({ title: "Launch" }),
  );

  assert.equal(state.status, "error");
  assert.equal(updateMilestone.mock.callCount(), 0);
});

test("an invalid target date, an unknown status or an oversized update is a field error", async () => {
  const cases = [
    { field: "targetDate", value: "2026-02-31", message: "Enter a valid target date." },
    { field: "targetDate", value: "next week", message: "Enter a valid target date." },
    { field: "status", value: "SHIPPED", message: "Pick a status from the list." },
    {
      field: "clientFacingUpdate",
      value: "x".repeat(4001),
      message: "Keep the client-facing update under 4000 characters.",
    },
  ] as const;

  for (const { field, value, message } of cases) {
    const state = await createMilestoneAction(
      "rel-1",
      "proj-1",
      IDLE,
      form({ title: "Launch", [field]: value }),
    );

    assert.equal(state.status, "error", field);
    assert.deepEqual(state.errors, { [field]: message });
  }
  assert.equal(createMilestone.mock.callCount(), 0);
});

test("a valid target date is stored at UTC midnight and a 4000-character update is accepted", async () => {
  await assert.rejects(
    createMilestoneAction(
      "rel-1",
      "proj-1",
      IDLE,
      form({
        title: "Launch",
        status: "IN_PROGRESS",
        targetDate: "2026-12-01",
        clientFacingUpdate: "x".repeat(4000),
      }),
    ),
    /REDIRECT/,
  );

  const input = createMilestone.mock.calls[0]?.arguments[0] as {
    status: string;
    targetDate: Date;
  };
  assert.equal(input.status, "IN_PROGRESS");
  assert.equal(input.targetDate.toISOString(), "2026-12-01T00:00:00.000Z");
});
