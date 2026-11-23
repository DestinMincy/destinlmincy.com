import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * Contract Resend (Unit 17 R6), through the real server action and the real
 * claim in `lib/docusign/resend.ts`. Prisma and the DocuSign client are
 * stubbed. The 24-hour rule must hold on the server: a second resend inside
 * the window never reaches DocuSign.
 */
const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();
const resendEnvelope = mock.fn<(envelopeId: string) => Promise<void>>();

const contract = prismaModel("findFirst", "updateMany");

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", { namedExports: { prisma: { contract } } });
mock.module("@/lib/pdf/generate", { namedExports: { generateContractPdf: mock.fn() } });
mock.module("@/lib/storage/s3", {
  namedExports: {
    uploadToPrivateS3: mock.fn(),
    downloadFromPrivateS3: mock.fn(),
    deleteFromPrivateS3: mock.fn(),
  },
});
mock.module("@/lib/docusign/client", {
  namedExports: {
    resendEnvelope,
    sendEnvelopeForSigning: mock.fn(),
    findEnvelopesForContract: mock.fn(),
    getEnvelopeStatus: mock.fn(),
    downloadSignedPdf: mock.fn(),
  },
});
mock.module("@/lib/contracts/queries", {
  namedExports: { saveContractTemplateDraftSnapshot: mock.fn() },
});

type Actions = typeof import("@/lib/contracts/actions");
let resendContractAction: Actions["resendContractAction"];

const DAY_MS = 24 * 60 * 60 * 1000;
const REL_ID = "rel-1";
const CONTRACT_ID = "c1";

before(async () => {
  ({ resendContractAction } = await import("@/lib/contracts/actions"));
});

function outForSignature(overrides: Record<string, unknown> = {}) {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: CONTRACT_ID,
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
    lastReminderAt: null,
    reminderCount: 0,
    ...overrides,
  }));
}

beforeEach(() => {
  resetModels(contract);
  for (const fn of [getAdminUser, revalidatePath, resendEnvelope]) fn.mock.resetCalls();
  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  resendEnvelope.mock.mockImplementation(async () => undefined);
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  outForSignature();
});

function resend() {
  return resendContractAction(REL_ID, CONTRACT_ID, { status: "idle" }, new FormData());
}

async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const consoleError = mock.method(console, "error", () => undefined);
  try {
    return await run();
  } finally {
    consoleError.mock.restore();
  }
}

test("resend claims the reminder, then asks DocuSign to resend the envelope", async () => {
  let claimsBeforeSend = -1;
  resendEnvelope.mock.mockImplementation(async () => {
    claimsBeforeSend = contract.updateMany.mock.callCount();
  });
  const before = Date.now();
  const state = await resend();

  assert.equal(state.status, "success");
  assert.equal(resendEnvelope.mock.callCount(), 1);
  assert.deepEqual(resendEnvelope.mock.calls[0]?.arguments, ["env-1"]);

  assert.equal(contract.updateMany.mock.callCount(), 1);
  const claim = argsOf(contract.updateMany);
  const claimedAt = claim.data.lastReminderAt as Date;
  assert.ok(claimedAt.getTime() >= before);
  assert.deepEqual(claim.data.reminderCount, { increment: 1 });
  assert.deepEqual(claim.where, {
    id: CONTRACT_ID,
    clientRelationshipId: REL_ID,
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
    OR: [
      { lastReminderAt: null },
      { lastReminderAt: { lte: new Date(claimedAt.getTime() - DAY_MS) } },
    ],
  });

  assert.equal(claimsBeforeSend, 1, "the claim is written before DocuSign is called");

  const paths = revalidatePath.mock.calls.map((c) => c.arguments[0]);
  assert.ok(paths.includes("/admin"));
  assert.ok(paths.includes(`/admin/relationships/${REL_ID}/contracts`));
});

test("a second resend within 24 hours is rejected without calling DocuSign", async () => {
  outForSignature({ lastReminderAt: new Date(Date.now() - 2 * 60 * 60 * 1000), reminderCount: 1 });

  const state = await resend();

  assert.equal(state.status, "error");
  assert.match(state.message ?? "", /24 hours/);
  assert.equal(resendEnvelope.mock.callCount(), 0);
  assert.equal(contract.updateMany.mock.callCount(), 0);
  assert.equal(revalidatePath.mock.callCount(), 0);
});

test("losing the claim to a concurrent resend is rejected without calling DocuSign", async () => {
  // The read saw no reminder, but another request claimed it first.
  contract.updateMany.mock.mockImplementation(async () => ({ count: 0 }));

  const state = await resend();

  assert.equal(state.status, "error");
  assert.match(state.message ?? "", /24 hours/);
  assert.equal(resendEnvelope.mock.callCount(), 0);
});

test("a resend more than 24 hours after the last one goes through", async () => {
  outForSignature({ lastReminderAt: new Date(Date.now() - DAY_MS - 60_000), reminderCount: 2 });

  const state = await resend();

  assert.equal(state.status, "success");
  assert.equal(resendEnvelope.mock.callCount(), 1);
});

test("a DocuSign failure rolls the claim back to its previous values", async () => {
  const previous = new Date(Date.now() - 3 * DAY_MS);
  outForSignature({ lastReminderAt: previous, reminderCount: 2 });
  resendEnvelope.mock.mockImplementation(async () => {
    throw new Error("DocuSign is down");
  });

  const state = await quietly(resend);

  assert.equal(state.status, "error");
  assert.equal(contract.updateMany.mock.callCount(), 2);
  const claimedAt = argsOf(contract.updateMany, 0).data.lastReminderAt as Date;
  const rollback = argsOf(contract.updateMany, 1);
  assert.deepEqual(rollback.where, { id: CONTRACT_ID, lastReminderAt: claimedAt });
  assert.deepEqual(rollback.data, {
    lastReminderAt: previous,
    reminderCount: { decrement: 1 },
  });
  assert.equal(revalidatePath.mock.callCount(), 0);
});

test("only a contract out for signature with a real envelope can be resent", async () => {
  for (const overrides of [
    { status: "DRAFT", docusignEnvelopeId: null },
    { status: "CLIENT_SIGNED" },
    { status: "COMPLETE" },
    { docusignEnvelopeId: null },
    { docusignEnvelopeId: "pending:claim-1" },
  ]) {
    outForSignature(overrides);
    const state = await resend();
    assert.equal(state.status, "error", JSON.stringify(overrides));
  }
  assert.equal(contract.updateMany.mock.callCount(), 0);
  assert.equal(resendEnvelope.mock.callCount(), 0);
});

test("resend is scoped to the relationship and refuses a missing contract", async () => {
  contract.findFirst.mock.mockImplementation(async () => null);

  const state = await resend();

  assert.deepEqual(state, { status: "error", message: "Contract not found." });
  assert.deepEqual(argsOf(contract.findFirst).where, { id: CONTRACT_ID, clientRelationshipId: REL_ID });
  assert.equal(resendEnvelope.mock.callCount(), 0);
});

test("resend requires an admin", async () => {
  getAdminUser.mock.mockImplementation(async () => null);

  const state = await resend();

  assert.equal(state.status, "error");
  assert.equal(contract.findFirst.mock.callCount(), 0);
  assert.equal(resendEnvelope.mock.callCount(), 0);
});
