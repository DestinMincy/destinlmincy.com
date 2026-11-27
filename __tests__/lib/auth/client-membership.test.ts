import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, prismaOp, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * Invitation claim (Unit 17): an INVITED client user is linked to a Clerk
 * user only through one of that user's VERIFIED emails, and only when no
 * active membership already exists.
 */
const clientUser = prismaModel("findFirst", "findMany", "count", "updateMany");
const $transaction = prismaOp();

const getUser = mock.fn(async (_id: string) => ({
  emailAddresses: [
    { emailAddress: "Sam@LaurelBakery.test", verification: { status: "verified" } },
    { emailAddress: "old@laurelbakery.test", verification: { status: "unverified" } },
  ],
}));

neutraliseServerOnly();
mockPackage("@clerk/nextjs/server", {
  clerkClient: async () => ({ users: { getUser } }),
});
mock.module("@/lib/db/client", {
  namedExports: { prisma: { clientUser, $transaction } },
});

type Membership = typeof import("@/lib/auth/client-membership");
let findClientMembershipByClerkUserId: Membership["findClientMembershipByClerkUserId"];
let claimInvitedMemberships: Membership["claimInvitedMemberships"];

before(async () => {
  ({ findClientMembershipByClerkUserId, claimInvitedMemberships } = await import(
    "@/lib/auth/client-membership"
  ));
});

beforeEach(() => {
  resetModels(clientUser);
  getUser.mock.resetCalls();
  $transaction.mock.resetCalls();
});

const ACTIVE_ROW = {
  id: "cu-1",
  clientRelationshipId: "rel-1",
  clientRelationship: { name: "Laurel Bakery" },
};

test("an existing active membership never touches invitations", async () => {
  clientUser.findFirst.mock.mockImplementation(async () => ACTIVE_ROW);

  const membership = await findClientMembershipByClerkUserId("user_1");

  assert.equal(membership?.clientRelationshipId, "rel-1");
  assert.equal(clientUser.count.mock.callCount(), 0);
  assert.equal(getUser.mock.callCount(), 0);
});

test("with no pending invitations Clerk is not asked", async () => {
  clientUser.count.mock.mockImplementation(async () => 0);

  assert.equal(await claimInvitedMemberships("user_1"), 0);
  assert.equal(getUser.mock.callCount(), 0);
});

test("only verified emails, lowercased, are matched against invitations", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => []);

  await claimInvitedMemberships("user_1");

  assert.deepEqual(argsOf(clientUser.findMany).where, {
    status: "INVITED",
    email: { in: ["sam@laurelbakery.test"] },
  });
});

const INVITED_AT = new Date("2026-11-10T12:00:00Z");
const BEFORE_INVITE = new Date("2026-11-01T12:00:00Z");
const AFTER_INVITE = new Date("2026-11-20T12:00:00Z");
const INVITE = {
  id: "inv-1",
  clientRelationshipId: "rel-1",
  invitedAt: INVITED_AT,
  createdAt: INVITED_AT,
};
const RETIRE_INVITE = {
  where: { id: "inv-1", status: "INVITED" },
  data: { status: "REMOVED" },
};

test("a matching invitation becomes an active membership for that user", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);
  clientUser.findFirst.mock.mockImplementation(async () => null);
  clientUser.updateMany.mock.mockImplementation(async () => ({ count: 1 }));

  assert.equal(await claimInvitedMemberships("user_1"), 1);
  assert.deepEqual(argsOf(clientUser.updateMany), {
    where: { id: "inv-1", status: "INVITED" },
    data: { clerkUserId: "user_1", status: "ACTIVE" },
  });
});

const REMOVED_BEFORE_INVITE = { id: "old-1", status: "REMOVED", updatedAt: BEFORE_INVITE };

/** Runs the interactive transaction against the mocked model, as Prisma would. */
function runTransactions() {
  $transaction.mock.mockImplementation(async (run?: unknown) =>
    (run as (tx: { clientUser: typeof clientUser }) => Promise<unknown>)({ clientUser }),
  );
}

test("a row removed before the invitation was sent is reactivated instead of duplicated", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);
  clientUser.findFirst.mock.mockImplementation(async () => REMOVED_BEFORE_INVITE);
  clientUser.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  runTransactions();

  assert.equal(await claimInvitedMemberships("user_1"), 1);
  assert.equal($transaction.mock.callCount(), 1);
  // Each write only applies while the row is still in the state that was read.
  assert.deepEqual(argsOf(clientUser.updateMany, 0), RETIRE_INVITE);
  assert.deepEqual(argsOf(clientUser.updateMany, 1), {
    where: { id: "old-1", status: "REMOVED" },
    data: { status: "ACTIVE" },
  });
});

test("an invite withdrawn mid-claim does not reactivate the removed row", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);
  clientUser.findFirst.mock.mockImplementation(async () => REMOVED_BEFORE_INVITE);
  // The admin's removal of the invite committed first: nothing left to retire.
  clientUser.updateMany.mock.mockImplementation(async () => ({ count: 0 }));
  runTransactions();

  assert.equal(await claimInvitedMemberships("user_1"), 0);
  assert.equal(clientUser.updateMany.mock.callCount(), 1);
  assert.deepEqual(argsOf(clientUser.updateMany), RETIRE_INVITE);
});

test("an invitation older than the removal never reactivates the removed row", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);
  clientUser.findFirst.mock.mockImplementation(async () => ({
    id: "old-1",
    status: "REMOVED",
    updatedAt: AFTER_INVITE,
  }));

  assert.equal(await claimInvitedMemberships("user_1"), 0);
  assert.equal($transaction.mock.callCount(), 0);
  // The leftover invite is retired so it is not looked at again.
  assert.equal(clientUser.updateMany.mock.callCount(), 1);
  assert.deepEqual(argsOf(clientUser.updateMany), RETIRE_INVITE);
});

test("a removed user with a leftover invitation gets no membership back", async () => {
  // No active membership, one leftover invite, a row removed after it.
  clientUser.findFirst.mock.mockImplementation(async (args?: unknown) =>
    (args as { where: { status?: string } }).where.status === "ACTIVE"
      ? null
      : { id: "old-1", status: "REMOVED", updatedAt: AFTER_INVITE },
  );
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);

  assert.equal(await findClientMembershipByClerkUserId("user_1"), null);
});

test("an invitation for someone already active is retired without a second row", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);
  clientUser.findFirst.mock.mockImplementation(async () => ({
    id: "cu-1",
    status: "ACTIVE",
    updatedAt: AFTER_INVITE,
  }));

  assert.equal(await claimInvitedMemberships("user_1"), 1);
  assert.equal($transaction.mock.callCount(), 0);
  assert.deepEqual(argsOf(clientUser.updateMany), RETIRE_INVITE);
});

test("an admin attach that lands mid-claim does not fail the request", async () => {
  // The first findFirst is the active-membership read (none yet), the second
  // is the prior-row check (none yet), the third is the re-read after the
  // claim, by which time the admin's attach has committed.
  let reads = 0;
  clientUser.findFirst.mock.mockImplementation(async () => {
    reads += 1;
    return reads < 3 ? null : ACTIVE_ROW;
  });
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);
  let writes = 0;
  clientUser.updateMany.mock.mockImplementation(async () => {
    writes += 1;
    if (writes === 1) {
      throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    }
    return { count: 1 };
  });

  const membership = await findClientMembershipByClerkUserId("user_1");

  assert.equal(membership?.clientRelationshipId, "rel-1");
  assert.deepEqual(argsOf(clientUser.updateMany, 1), RETIRE_INVITE);
});

test("a database failure other than the attach race still surfaces", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [INVITE]);
  clientUser.findFirst.mock.mockImplementation(async () => null);
  clientUser.updateMany.mock.mockImplementation(async () => {
    throw Object.assign(new Error("connection lost"), { code: "P1001" });
  });

  await assert.rejects(claimInvitedMemberships("user_1"), /connection lost/);
});

test("a Clerk failure claims nothing", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  getUser.mock.mockImplementationOnce(async () => {
    throw new Error("clerk down");
  });

  assert.equal(await claimInvitedMemberships("user_1"), 0);
  assert.equal(clientUser.findMany.mock.callCount(), 0);
});
