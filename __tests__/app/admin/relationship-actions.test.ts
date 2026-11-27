import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  EMPTY_RELATIONSHIP_FORM_VALUES,
  type AttachClientUserFormState,
} from "@/lib/relationships/types";

/**
 * The relationship actions under the error shapes Prisma 7 raises with the pg
 * driver adapter: the violated constraint is in `meta.driverAdapterError`,
 * and there is no `meta.target`.
 */
const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();

const getUserList = mock.fn<(query: unknown) => Promise<{ data: unknown[] }>>();
const createInvitation = mock.fn<(input: unknown) => Promise<{ id: string }>>();
const revokeInvitation = mock.fn<(id: string) => Promise<unknown>>();
const clerkClient = mock.fn(async () => ({
  users: { getUserList },
  invitations: { createInvitation, revokeInvitation },
}));

const clientRelationship = prismaModel("findUnique", "findMany", "create");
const clientUser = prismaModel("findUnique", "findFirst", "create", "update", "updateMany");
const $transaction = mock.fn<(operations: Promise<unknown>[]) => Promise<unknown>>();

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("@clerk/nextjs/server", { clerkClient });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", {
  namedExports: { prisma: { $transaction, clientRelationship, clientUser } },
});

type Actions = typeof import("@/app/admin/relationships/actions");

let createRelationshipAction: Actions["createRelationshipAction"];
let attachClientUserAction: Actions["attachClientUserAction"];

const ATTACH_IDLE: AttachClientUserFormState = { status: "idle", email: "", errors: {} };
const SAVE_ERROR = "Something went wrong while saving. Try again.";

/** P2002 as `@prisma/adapter-pg` 7 reports a Postgres 23505. */
function uniqueViolation(index: string): Error {
  return new Prisma.PrismaClientKnownRequestError(
    `Unique constraint failed on the constraint: \`${index}\``,
    {
      code: "P2002",
      clientVersion: "7.10.0",
      meta: {
        modelName: "ClientUser",
        driverAdapterError: {
          name: "DriverAdapterError",
          cause: {
            kind: "UniqueConstraintViolation",
            constraint: { index },
            originalCode: "23505",
            originalMessage: `duplicate key value violates unique constraint "${index}"`,
          },
        },
      },
    },
  );
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

before(async () => {
  ({ createRelationshipAction, attachClientUserAction } = await import(
    "@/app/admin/relationships/actions"
  ));
});

beforeEach(() => {
  resetModels(clientRelationship, clientUser);
  for (const fn of [
    getAdminUser,
    revalidatePath,
    redirect,
    getUserList,
    createInvitation,
    revokeInvitation,
    $transaction,
  ]) {
    fn.mock.resetCalls();
  }
  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  redirect.mock.mockImplementation((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  });
  clientRelationship.findUnique.mock.mockImplementation(async () => null);
  clientRelationship.findMany.mock.mockImplementation(async () => []);
  clientUser.findUnique.mock.mockImplementation(async () => null);
  clientUser.findFirst.mock.mockImplementation(async () => null);
  getUserList.mock.mockImplementation(async () => ({ data: [] }));
  createInvitation.mock.mockImplementation(async () => ({ id: "inv_1" }));
  revokeInvitation.mock.mockImplementation(async () => ({}));
  $transaction.mock.mockImplementation(async (operations) => Promise.all(operations));
});

test("a slug taken by a concurrent create is retried with a fresh slug", async () => {
  let calls = 0;
  clientRelationship.create.mock.mockImplementation(async () => {
    calls += 1;
    if (calls === 1) throw uniqueViolation("client_relationships_slug_key");
    return { id: "rel-2" };
  });

  await assert.rejects(
    createRelationshipAction(
      { status: "idle", values: EMPTY_RELATIONSHIP_FORM_VALUES, errors: {} },
      form({ name: "Acme Co", lifecycle: "LEAD" }),
    ),
    /REDIRECT:\/admin\/relationships\/rel-2$/,
  );

  assert.equal(clientRelationship.create.mock.callCount(), 2);
});

test("a slug that keeps colliding ends as a save error after three attempts", async () => {
  clientRelationship.create.mock.mockImplementation(async () => {
    throw uniqueViolation("client_relationships_slug_key");
  });

  const state = await createRelationshipAction(
    { status: "idle", values: EMPTY_RELATIONSHIP_FORM_VALUES, errors: {} },
    form({ name: "Acme Co", lifecycle: "LEAD" }),
  );

  assert.equal(state.formError, SAVE_ERROR);
  assert.equal(clientRelationship.create.mock.callCount(), 3);
});

test("the slug is picked from one lookup over every candidate", async () => {
  clientRelationship.findMany.mock.mockImplementation(async () => [
    { slug: "acme-co" },
    { slug: "acme-co-2" },
  ]);
  clientRelationship.create.mock.mockImplementation(async () => ({ id: "rel-3" }));

  await assert.rejects(
    createRelationshipAction(
      { status: "idle", values: EMPTY_RELATIONSHIP_FORM_VALUES, errors: {} },
      form({ name: "Acme Co", lifecycle: "LEAD" }),
    ),
    /REDIRECT/,
  );

  assert.equal(clientRelationship.findMany.mock.callCount(), 1);
  const candidates = (argsOf(clientRelationship.findMany).where.slug as { in: string[] }).in;
  assert.equal(candidates.length, 100);
  assert.deepEqual(candidates.slice(0, 3), ["acme-co", "acme-co-2", "acme-co-3"]);
  assert.equal(argsOf(clientRelationship.create).data.slug, "acme-co-3");
});

test("a suffixed slug candidate never exceeds the slug length limit", async () => {
  clientRelationship.create.mock.mockImplementation(async () => ({ id: "rel-4" }));

  await assert.rejects(
    createRelationshipAction(
      { status: "idle", values: EMPTY_RELATIONSHIP_FORM_VALUES, errors: {} },
      form({ name: "a".repeat(100), lifecycle: "LEAD" }),
    ),
    /REDIRECT/,
  );

  const candidates = (argsOf(clientRelationship.findMany).where.slug as { in: string[] }).in;
  assert.ok(candidates.every((candidate) => candidate.length <= 64));
  assert.equal(candidates[99], `${"a".repeat(60)}-100`);
});

/** Clerk knows this email as a verified account. */
function existingClerkUser() {
  getUserList.mock.mockImplementation(async () => ({
    data: [
      {
        id: "user_1",
        firstName: "Sam",
        lastName: "Lee",
        emailAddresses: [
          { emailAddress: "sam@example.com", verification: { status: "verified" } },
        ],
      },
    ],
  }));
}

test("attaching to a relationship that no longer exists says so", async () => {
  existingClerkUser();
  $transaction.mock.mockImplementation(async () => {
    throw new Prisma.PrismaClientKnownRequestError(
      "Foreign key constraint violated on the constraint: `client_users_clientRelationshipId_fkey`",
      {
        code: "P2003",
        clientVersion: "7.10.0",
        meta: {
          modelName: "ClientUser",
          driverAdapterError: {
            name: "DriverAdapterError",
            cause: {
              kind: "ForeignKeyConstraintViolation",
              constraint: { index: "client_users_clientRelationshipId_fkey" },
            },
          },
        },
      },
    );
  });

  const state = await attachClientUserAction(
    "rel-gone",
    ATTACH_IDLE,
    form({ email: "sam@example.com" }),
  );

  assert.equal(state.formError, "That relationship no longer exists.");
  assert.equal(clientRelationship.findUnique.mock.callCount(), 0);
});

test("nobody is invited to a relationship that no longer exists", async () => {
  const state = await attachClientUserAction(
    "rel-gone",
    ATTACH_IDLE,
    form({ email: "new@example.com" }),
  );

  assert.equal(state.formError, "That relationship no longer exists.");
  assert.equal(createInvitation.mock.callCount(), 0);
});

test("an email that already has an open invitation is not invited again", async () => {
  clientRelationship.findUnique.mock.mockImplementation(async () => ({
    users: [{ id: "cu-1" }],
  }));

  const state = await attachClientUserAction(
    "rel-1",
    ATTACH_IDLE,
    form({ email: "new@example.com" }),
  );

  assert.equal(state.errors.email, "That email already has an invitation.");
  assert.equal(createInvitation.mock.callCount(), 0);
});

test("an attach that loses to a concurrent attach says the person is already attached", async () => {
  existingClerkUser();
  $transaction.mock.mockImplementation(async () => {
    throw uniqueViolation("client_users_clientRelationshipId_clerkUserId_key");
  });

  const state = await attachClientUserAction(
    "rel-1",
    ATTACH_IDLE,
    form({ email: "Sam@Example.com" }),
  );

  assert.deepEqual(state, {
    status: "error",
    email: "sam@example.com",
    errors: { email: "That person is already attached to this relationship." },
  });
});

test("an invitation whose row cannot be saved is revoked", async () => {
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ users: [] }));
  clientUser.create.mock.mockImplementation(async () => {
    throw new Error("connection lost");
  });

  const state = await attachClientUserAction(
    "rel-1",
    ATTACH_IDLE,
    form({ email: "new@example.com" }),
  );

  assert.equal(state.formError, SAVE_ERROR);
  assert.equal(createInvitation.mock.callCount(), 1);
  assert.deepEqual(revokeInvitation.mock.calls[0]?.arguments, ["inv_1"]);
});

test("a failed revoke still reports the save error", async () => {
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ users: [] }));
  clientUser.create.mock.mockImplementation(async () => {
    throw new Error("connection lost");
  });
  revokeInvitation.mock.mockImplementation(async () => {
    throw new Error("clerk down");
  });

  const state = await attachClientUserAction(
    "rel-1",
    ATTACH_IDLE,
    form({ email: "new@example.com" }),
  );

  assert.equal(state.formError, SAVE_ERROR);
  assert.equal(revokeInvitation.mock.callCount(), 1);
});

test("a saved invitation is not revoked", async () => {
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ users: [] }));
  clientUser.create.mock.mockImplementation(async () => ({ id: "cu-1" }));

  const state = await attachClientUserAction(
    "rel-1",
    ATTACH_IDLE,
    form({ email: "new@example.com" }),
  );

  assert.equal(state.status, "idle");
  assert.equal(argsOf(clientUser.create).data.clerkInvitationId, "inv_1");
  assert.equal(revokeInvitation.mock.callCount(), 0);
});
