import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * `resolveClientSigning` is the authorization boundary for portal "Review and
 * sign". It must scope the lookup to the caller's relationship in the query,
 * open only contracts waiting on the client, and only for the named signer.
 */
const contract = prismaModel("findFirst");

mock.module("@/lib/db/client", {
  namedExports: { prisma: { contract } },
});

type Signing = typeof import("@/lib/contracts/signing");
let resolveClientSigning: Signing["resolveClientSigning"];

before(async () => {
  ({ resolveClientSigning } = await import("@/lib/contracts/signing"));
});

beforeEach(() => {
  resetModels(contract);
});

function stored(overrides: Record<string, unknown> = {}) {
  contract.findFirst.mock.mockImplementation(async () => ({
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
    signerEmail: "Sam@LaurelBakery.test",
    ...overrides,
  }));
}

const REQUEST = {
  contractId: "c1",
  clientRelationshipId: "rel-1",
  callerEmail: "sam@laurelbakery.test",
};

test("the designated signer gets the envelope", async () => {
  stored();
  assert.deepEqual(await resolveClientSigning(REQUEST), { status: "ok", envelopeId: "env-1" });
});

test("the lookup is scoped to the caller's relationship in the query", async () => {
  stored();
  await resolveClientSigning(REQUEST);
  assert.deepEqual(argsOf(contract.findFirst).where, { id: "c1", clientRelationshipId: "rel-1" });
});

test("no membership reads nothing", async () => {
  const result = await resolveClientSigning({ ...REQUEST, clientRelationshipId: null });
  assert.deepEqual(result, { status: "not-found" });
  assert.equal(contract.findFirst.mock.callCount(), 0);
});

test("a contract outside the relationship is not found", async () => {
  contract.findFirst.mock.mockImplementation(async () => null);
  assert.deepEqual(await resolveClientSigning(REQUEST), { status: "not-found" });
});

test("another member of the relationship is not the signer", async () => {
  stored();
  const result = await resolveClientSigning({ ...REQUEST, callerEmail: "jo@laurelbakery.test" });
  assert.deepEqual(result, { status: "not-signer" });
});

test("an unverified caller email never matches", async () => {
  stored();
  const result = await resolveClientSigning({ ...REQUEST, callerEmail: null });
  assert.deepEqual(result, { status: "not-signer" });
});

test("only a contract waiting on the client can be opened", async () => {
  for (const status of ["DRAFT", "GENERATED", "CLIENT_SIGNED", "COMPLETE", "VOIDED"]) {
    stored({ status });
    assert.deepEqual(await resolveClientSigning(REQUEST), { status: "not-awaiting" }, status);
  }
});

test("a pending send claim is not an envelope", async () => {
  stored({ docusignEnvelopeId: "pending:abc" });
  assert.deepEqual(await resolveClientSigning(REQUEST), { status: "not-awaiting" });
});
