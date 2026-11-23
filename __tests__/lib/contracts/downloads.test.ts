import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * `resolveContractDownload` is the authorization boundary for contract PDF
 * downloads. The assertions below care about two things: that a non-admin's
 * lookup is scoped to their own relationship *in the query*, and that the key
 * handed back is read from the row rather than from the caller.
 */
const contract = prismaModel("findFirst");

mock.module("@/lib/db/client", {
  namedExports: { prisma: { contract } },
});

type Downloads = typeof import("@/lib/contracts/downloads");

let resolveContractDownload: Downloads["resolveContractDownload"];
let parseContractDocumentKind: Downloads["parseContractDocumentKind"];
let isPrivateStorageConfigured: Downloads["isPrivateStorageConfigured"];

before(async () => {
  ({
    resolveContractDownload,
    parseContractDocumentKind,
    isPrivateStorageConfigured,
  } = await import("@/lib/contracts/downloads"));
});

beforeEach(() => {
  resetModels(contract);
});

function storedContract(
  overrides: { s3Key?: string | null; signedS3Key?: string | null } = {},
) {
  contract.findFirst.mock.mockImplementation(async () => ({
    s3Key: "contracts/rel-1/generated.pdf",
    signedS3Key: "contracts/rel-1/signed-env-9.pdf",
    ...overrides,
  }));
}

// ── Document kind parsing ────────────────────────────────────────────────────

test("only the two known document kinds are accepted", () => {
  assert.equal(parseContractDocumentKind("generated"), "generated");
  assert.equal(parseContractDocumentKind("signed"), "signed");
});

test("an unknown or absent document kind is rejected", () => {
  for (const value of [
    null,
    undefined,
    "",
    "GENERATED",
    "other",
    "../../secrets.pdf",
  ]) {
    assert.equal(
      parseContractDocumentKind(value),
      null,
      `${String(value)} must not resolve to a document kind`,
    );
  }
});

// ── Authorization ────────────────────────────────────────────────────────────

test("a non-admin lookup is scoped to the caller's own relationship", async () => {
  storedContract();

  const result = await resolveContractDownload({
    contractId: "c1",
    kind: "generated",
    isAdmin: false,
    clientRelationshipId: "rel-1",
  });

  assert.deepEqual(result, {
    status: "ok",
    key: "contracts/rel-1/generated.pdf",
  });
  // The relationship and the sent-only rule must be part of the query, not
  // applied afterwards.
  assert.deepEqual(argsOf(contract.findFirst).where, {
    id: "c1",
    clientRelationshipId: "rel-1",
    status: { in: ["SENT_FOR_SIGNING", "CLIENT_SIGNED", "COMPLETE", "VOIDED"] },
  });
});

test("a non-admin asking for an unsent contract gets not-found, for either document", async () => {
  // A DRAFT or GENERATED contract in the caller's own relationship: the
  // status filter in the query matches nothing, exactly as for a contract
  // that does not exist.
  contract.findFirst.mock.mockImplementation(async (args: unknown) => {
    const where = (args as { where: { status?: { in: string[] } } }).where;
    const row = { status: "GENERATED", s3Key: "contracts/rel-1/generated.pdf", signedS3Key: null };
    return !where.status || where.status.in.includes(row.status) ? row : null;
  });

  for (const kind of ["generated", "signed"] as const) {
    const result = await resolveContractDownload({
      contractId: "c1",
      kind,
      isAdmin: false,
      clientRelationshipId: "rel-1",
    });
    assert.deepEqual(result, { status: "not-found" });
  }
});

test("an admin can still download an unsent contract", async () => {
  contract.findFirst.mock.mockImplementation(async (args: unknown) => {
    const where = (args as { where: { status?: { in: string[] } } }).where;
    const row = { status: "DRAFT", s3Key: "contracts/rel-1/generated.pdf", signedS3Key: null };
    return !where.status || where.status.in.includes(row.status) ? row : null;
  });

  const result = await resolveContractDownload({
    contractId: "c1",
    kind: "generated",
    isAdmin: true,
    clientRelationshipId: null,
  });

  assert.deepEqual(result, { status: "ok", key: "contracts/rel-1/generated.pdf" });
  assert.deepEqual(argsOf(contract.findFirst).where, { id: "c1" });
});

test("a non-admin with no membership is refused without querying", async () => {
  storedContract();

  const result = await resolveContractDownload({
    contractId: "c1",
    kind: "generated",
    isAdmin: false,
    clientRelationshipId: null,
  });

  assert.deepEqual(result, { status: "not-found" });
  assert.equal(
    contract.findFirst.mock.callCount(),
    0,
    "there is nothing to scope the read to, so no query should run",
  );
});

test("a non-admin asking for another relationship's contract gets not-found", async () => {
  // The relationship-scoped query matches nothing.
  contract.findFirst.mock.mockImplementation(async () => null);

  const result = await resolveContractDownload({
    contractId: "someone-elses-contract",
    kind: "signed",
    isAdmin: false,
    clientRelationshipId: "rel-1",
  });

  assert.deepEqual(result, { status: "not-found" });
});

test("an admin may read a contract in any relationship", async () => {
  storedContract();

  const result = await resolveContractDownload({
    contractId: "c1",
    kind: "signed",
    isAdmin: true,
    clientRelationshipId: null,
  });

  assert.deepEqual(result, {
    status: "ok",
    key: "contracts/rel-1/signed-env-9.pdf",
  });
  assert.deepEqual(argsOf(contract.findFirst).where, { id: "c1" });
});

// ── Key selection ───────────────────────────────────────────────────────────

test("the generated and signed kinds select different stored keys", async () => {
  storedContract();

  const generated = await resolveContractDownload({
    contractId: "c1",
    kind: "generated",
    isAdmin: true,
    clientRelationshipId: null,
  });
  const signed = await resolveContractDownload({
    contractId: "c1",
    kind: "signed",
    isAdmin: true,
    clientRelationshipId: null,
  });

  assert.notEqual(
    generated.status === "ok" ? generated.key : null,
    signed.status === "ok" ? signed.key : null,
  );
});

test("only the two key columns are read, never a caller-supplied key", async () => {
  storedContract();

  await resolveContractDownload({
    contractId: "c1",
    kind: "generated",
    isAdmin: true,
    clientRelationshipId: null,
  });

  assert.deepEqual(argsOf(contract.findFirst).select, {
    s3Key: true,
    signedS3Key: true,
  });
});

test("a document that was never stored is not-found", async () => {
  storedContract({ signedS3Key: null });

  const result = await resolveContractDownload({
    contractId: "c1",
    kind: "signed",
    isAdmin: true,
    clientRelationshipId: null,
  });

  assert.deepEqual(result, { status: "not-found" });
});

test("a contract with no generated PDF yet is not-found", async () => {
  storedContract({ s3Key: null });

  const result = await resolveContractDownload({
    contractId: "c1",
    kind: "generated",
    isAdmin: false,
    clientRelationshipId: "rel-1",
  });

  assert.deepEqual(result, { status: "not-found" });
});

// ── Storage configuration ───────────────────────────────────────────────────

test("private storage counts as configured only when both variables are set", () => {
  const original = {
    region: process.env.AWS_REGION,
    bucket: process.env.S3_PRIVATE_BUCKET,
  };
  try {
    process.env.AWS_REGION = "us-east-1";
    process.env.S3_PRIVATE_BUCKET = "contracts";
    assert.equal(isPrivateStorageConfigured(), true);

    delete process.env.S3_PRIVATE_BUCKET;
    assert.equal(isPrivateStorageConfigured(), false);

    process.env.S3_PRIVATE_BUCKET = "contracts";
    delete process.env.AWS_REGION;
    assert.equal(isPrivateStorageConfigured(), false);
  } finally {
    if (original.region === undefined) delete process.env.AWS_REGION;
    else process.env.AWS_REGION = original.region;
    if (original.bucket === undefined) delete process.env.S3_PRIVATE_BUCKET;
    else process.env.S3_PRIVATE_BUCKET = original.bucket;
  }
});
