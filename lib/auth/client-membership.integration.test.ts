import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { prisma } from "@/lib/db/client";

/**
 * Attach, remove and invitation claim against a real database: a leftover
 * invitation must never bring a removed person back, and an admin attach
 * that lands during a claim must not fail the portal request. Only Clerk,
 * the admin check and revalidation are stubbed.
 */

type ClerkEmail = { emailAddress: string; verification: { status: string } };
type ClerkUser = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  emailAddresses: ClerkEmail[];
};

let clerkUsers: ClerkUser[] = [];

const users = {
  getUser: async (id: string) => {
    const user = clerkUsers.find((candidate) => candidate.id === id);
    if (!user) throw new Error("no such Clerk user");
    return user;
  },
  getUserList: async ({ emailAddress }: { emailAddress: string[] }) => ({
    data: clerkUsers.filter((candidate) =>
      candidate.emailAddresses.some((address) =>
        emailAddress.includes(address.emailAddress.toLowerCase()),
      ),
    ),
  }),
};
const revokeInvitation = mock.fn(async (_id: string) => ({}));
let invitationFails = false;
const createInvitation = mock.fn(async ({ emailAddress }: { emailAddress: string }) => {
  if (invitationFails) throw new Error("Clerk is down");
  return { id: `inv_created_${emailAddress}` };
});

neutraliseServerOnly();
mockPackage("@clerk/nextjs/server", {
  clerkClient: async () => ({ users, invitations: { revokeInvitation, createInvitation } }),
});
mockPackage("@/lib/auth/require-admin", { getAdminUser: async () => ({ id: "admin" }) });
mockPackage("next/cache", { revalidatePath: () => undefined });
mockPackage("next/navigation", {
  redirect: (url: string) => {
    throw Object.assign(new Error("REDIRECT"), { url });
  },
});

type Actions = typeof import("@/app/admin/relationships/actions");
type Membership = typeof import("./client-membership");
let actions: Actions;
let membership: Membership;

const prefix = `itest-claim-${Date.now()}`;
const IDLE_ATTACH = { status: "idle" as const, email: "", errors: {} };
const IDLE_SIMPLE = { status: "idle" as const };
const DAY = 24 * 60 * 60 * 1000;

let sequence = 0;
let relationshipId = "";
let email = "";
let clerkUserId = "";

function attachForm(value: string): FormData {
  const form = new FormData();
  form.set("email", value);
  return form;
}

async function invite(invitedAt: Date): Promise<string> {
  const row = await prisma.clientUser.create({
    data: {
      clientRelationshipId: relationshipId,
      email,
      status: "INVITED",
      invitedAt,
      clerkInvitationId: `inv_${prefix}_${sequence}`,
    },
    select: { id: true },
  });
  return row.id;
}

async function rows() {
  return prisma.clientUser.findMany({
    where: { clientRelationshipId: relationshipId },
    orderBy: { createdAt: "asc" },
    select: { id: true, status: true, clerkUserId: true },
  });
}

before(async () => {
  actions = await import("@/app/admin/relationships/actions");
  membership = await import("./client-membership");
});

beforeEach(async () => {
  sequence += 1;
  email = `${prefix}-${sequence}@example.test`;
  clerkUserId = `user_${prefix}_${sequence}`;
  clerkUsers = [
    {
      id: clerkUserId,
      firstName: "Sam",
      lastName: "Rivera",
      emailAddresses: [{ emailAddress: email, verification: { status: "verified" } }],
    },
  ];
  const relationship = await prisma.clientRelationship.create({
    data: { name: `${prefix} ${sequence}`, slug: `${prefix}-${sequence}` },
    select: { id: true },
  });
  relationshipId = relationship.id;
});

after(async () => {
  await prisma.clientRelationship.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.$disconnect();
});

test("attaching a person retires their leftover invitation, so a removal sticks", async () => {
  const inviteId = await invite(new Date(Date.now() - DAY));

  const attached = await actions.attachClientUserAction(
    relationshipId,
    IDLE_ATTACH,
    attachForm(email),
  );
  assert.equal(attached.status, "idle");

  const afterAttach = await rows();
  assert.deepEqual(
    afterAttach.map((row) => row.status).sort(),
    ["ACTIVE", "REMOVED"],
    "one active membership and the invite retired in the same attach",
  );
  assert.equal(afterAttach.find((row) => row.id === inviteId)?.status, "REMOVED");
  assert.ok(await membership.findClientMembershipByClerkUserId(clerkUserId));

  const active = afterAttach.find((row) => row.status === "ACTIVE");
  assert.ok(active);
  const removed = await actions.removeClientUserAction(relationshipId, active.id, IDLE_SIMPLE);
  assert.equal(removed.status, "idle");

  // The removed person's next portal request.
  assert.equal(await membership.findClientMembershipByClerkUserId(clerkUserId), null);
  assert.deepEqual(
    (await rows()).map((row) => row.status),
    ["REMOVED", "REMOVED"],
  );
});

test("an invitation left over from before the removal never reactivates the person", async () => {
  // Data from before the attach fix: an ACTIVE row beside a stale invite.
  const inviteId = await invite(new Date(Date.now() - DAY));
  const member = await prisma.clientUser.create({
    data: { clientRelationshipId: relationshipId, clerkUserId, email, status: "ACTIVE" },
    select: { id: true },
  });
  await actions.removeClientUserAction(relationshipId, member.id, IDLE_SIMPLE);

  assert.equal(await membership.claimInvitedMemberships(clerkUserId), 0);
  assert.equal(await membership.findClientMembershipByClerkUserId(clerkUserId), null);

  const result = await rows();
  assert.equal(result.find((row) => row.id === member.id)?.status, "REMOVED");
  assert.equal(result.find((row) => row.id === inviteId)?.status, "REMOVED");
});

test("an invitation sent after the removal brings the person back on the same row", async () => {
  const member = await prisma.clientUser.create({
    data: { clientRelationshipId: relationshipId, clerkUserId, email, status: "ACTIVE" },
    select: { id: true },
  });
  await actions.removeClientUserAction(relationshipId, member.id, IDLE_SIMPLE);
  const inviteId = await invite(new Date(Date.now() + 1000));

  const found = await membership.findClientMembershipByClerkUserId(clerkUserId);

  assert.equal(found?.clientUserId, member.id);
  const result = await rows();
  assert.equal(result.length, 2);
  assert.equal(result.find((row) => row.id === inviteId)?.status, "REMOVED");
});

test("a first sign-in claims the invitation", async () => {
  const inviteId = await invite(new Date());

  const found = await membership.findClientMembershipByClerkUserId(clerkUserId);

  assert.equal(found?.clientUserId, inviteId);
  assert.deepEqual(await rows(), [{ id: inviteId, status: "ACTIVE", clerkUserId }]);
});

test("the portal layout and page looking up at once both see a just-claimed invitation", async () => {
  // Next renders the portal layout and page concurrently; on the first visit
  // after an invitation one call claims it and the other must still find the
  // membership, or the page renders empty. A single process rarely produces
  // the losing interleaving, so this is a smoke test; tests/e2e/full-flow
  // ("admin invites the client...") reproduced the bug against next dev.
  const inviteId = await invite(new Date());

  const [layout, page] = await Promise.all([
    membership.findClientMembershipByClerkUserId(clerkUserId),
    membership.findClientMembershipByClerkUserId(clerkUserId),
  ]);

  assert.equal(layout?.clientUserId, inviteId);
  assert.equal(page?.clientUserId, inviteId);
});

test("an admin attach that commits during the claim does not fail the request", async () => {
  const inviteId = await invite(new Date());

  // Hold an attach open: its row is invisible to the claim's prior check,
  // and the claim's update then waits on the unique index until it commits.
  let inserted!: () => void;
  let release!: () => void;
  const insertedSignal = new Promise<void>((resolve) => (inserted = resolve));
  const gate = new Promise<void>((resolve) => (release = resolve));
  const attach = prisma.$transaction(
    async (tx) => {
      await tx.clientUser.create({
        data: { clientRelationshipId: relationshipId, clerkUserId, email, status: "ACTIVE" },
      });
      inserted();
      await gate;
    },
    { timeout: 20_000 },
  );
  await insertedSignal;

  const claim = membership.findClientMembershipByClerkUserId(clerkUserId);
  await new Promise((resolve) => setTimeout(resolve, 750));
  release();
  await attach;

  const found = await claim;
  assert.ok(found, "the portal request resolves to the admin's attached row");
  const result = await rows();
  assert.equal(result.filter((row) => row.status === "ACTIVE").length, 1);
  assert.equal(result.find((row) => row.id === inviteId)?.status, "REMOVED");
});

function relationshipForm(name: string, contactEmail: string): FormData {
  const form = new FormData();
  form.set("name", name);
  form.set("lifecycle", "PROPOSAL");
  form.set("primaryContactName", "Pat Lee");
  form.set("primaryContactEmail", contactEmail);
  return form;
}

async function createRelationship(name: string, contactEmail: string): Promise<string> {
  try {
    await actions.createRelationshipAction(
      { status: "idle", values: {} as never, errors: {} },
      relationshipForm(name, contactEmail),
    );
  } catch (error: unknown) {
    const url = (error as { url?: string }).url;
    if (url) return url;
    throw error;
  }
  throw new Error("createRelationshipAction did not redirect");
}

test("creating a relationship invites its primary contact", async () => {
  const contact = `${prefix}-contact-${sequence}@example.test`;
  invitationFails = false;

  const url = await createRelationship(`${prefix} create ${sequence}`, ` ${contact.toUpperCase()} `);

  assert.match(url, /^\/admin\/relationships\/[^/?]+$/, "no failure flag on the redirect");
  const id = url.split("/").pop()!;
  const invited = await prisma.clientUser.findMany({
    where: { clientRelationshipId: id },
    select: { email: true, status: true, clerkInvitationId: true },
  });
  assert.deepEqual(invited, [
    { email: contact, status: "INVITED", clerkInvitationId: `inv_created_${contact}` },
  ]);
});

test("a failed invite still creates the relationship and says so on the Overview", async () => {
  const contact = `${prefix}-down-${sequence}@example.test`;
  invitationFails = true;

  const url = await createRelationship(`${prefix} down ${sequence}`, contact);
  invitationFails = false;

  assert.match(url, /\?invite=failed$/);
  const id = url.split("/").pop()!.split("?")[0]!;
  assert.ok(await prisma.clientRelationship.findUnique({ where: { id }, select: { id: true } }));
  assert.equal(await prisma.clientUser.count({ where: { clientRelationshipId: id } }), 0);
});
