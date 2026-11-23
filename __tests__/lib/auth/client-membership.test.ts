import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, prismaOp, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * Invitation claim (Unit 17): an INVITED client user is linked to a Clerk
 * user only through one of that user's VERIFIED emails, and only when no
 * active membership already exists.
 */
const clientUser = prismaModel("findFirst", "findMany", "count", "updateMany", "update");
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

test("a matching invitation becomes an active membership for that user", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [
    { id: "inv-1", clientRelationshipId: "rel-1" },
  ]);
  clientUser.findFirst.mock.mockImplementation(async () => null);

  assert.equal(await claimInvitedMemberships("user_1"), 1);
  assert.deepEqual(argsOf(clientUser.updateMany), {
    where: { id: "inv-1", status: "INVITED" },
    data: { clerkUserId: "user_1", status: "ACTIVE" },
  });
});

test("a prior row in the same relationship is reactivated instead of duplicated", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  clientUser.findMany.mock.mockImplementation(async () => [
    { id: "inv-1", clientRelationshipId: "rel-1" },
  ]);
  clientUser.findFirst.mock.mockImplementation(async () => ({ id: "old-1" }));

  assert.equal(await claimInvitedMemberships("user_1"), 1);
  assert.equal($transaction.mock.callCount(), 1);
  assert.equal(clientUser.updateMany.mock.callCount(), 0);
});

test("a Clerk failure claims nothing", async () => {
  clientUser.count.mock.mockImplementation(async () => 1);
  getUser.mock.mockImplementationOnce(async () => {
    throw new Error("clerk down");
  });

  assert.equal(await claimInvitedMemberships("user_1"), 0);
  assert.equal(clientUser.findMany.mock.callCount(), 0);
});
