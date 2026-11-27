import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";
import { EnvelopeNotAttemptedError } from "@/lib/docusign/envelope-state";

/**
 * What a failed send does with its claim. A claim is released only when the
 * failure proves DocuSign created no envelope; otherwise it is kept, because
 * releasing it would let a second send create a duplicate envelope.
 */
const contract = prismaModel("findFirst", "updateMany");
const clientRelationship = prismaModel("findUnique");

mock.module("@/lib/db/client", {
  namedExports: { prisma: { contract, clientRelationship } },
});
mock.module("@/lib/notifications/events", {
  namedExports: { notifyContractSent: mock.fn(async () => ({ status: "sent" })) },
});

type Workflow = typeof import("@/lib/docusign/workflow");
let sendContractToDocuSign: Workflow["sendContractToDocuSign"];
let staleAfterMs = 0;
let recheckAfterMs = 0;

before(async () => {
  ({
    sendContractToDocuSign,
    SEND_CLAIM_STALE_AFTER_MS: staleAfterMs,
    AMBIGUOUS_SEND_RECHECK_AFTER_MS: recheckAfterMs,
  } = await import("@/lib/docusign/workflow"));
});

beforeEach(() => {
  resetModels(contract, clientRelationship);
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    signerEmail: "client@example.com",
    docusignEnvelopeId: null,
    sentAt: null,
    s3Key: "contracts/rel-1/c1.pdf",
    s3Bucket: "bucket",
    title: "Services agreement",
  }));
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
});

type Dependencies = Parameters<Workflow["sendContractToDocuSign"]>[2];

function deps(overrides: Partial<Dependencies>): Dependencies {
  return {
    createEnvelope: async () => ({ envelopeId: "env-1", status: "sent" }),
    getPdf: async () => Buffer.from("%PDF-1.7"),
    admin: { email: "admin@example.com", name: "Admin" },
    webhookUrl: "https://app.example.com/api/webhooks/docusign",
    ...overrides,
  };
}

function httpError(status: number): Error {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status },
  });
}

/** The write the failed send made to its own claim (call 0 is the claim itself). */
async function claimWriteAfter(overrides: Partial<Dependencies>, message: RegExp) {
  await assert.rejects(sendContractToDocuSign("rel-1", "c1", deps(overrides)), message);
  assert.equal(contract.updateMany.mock.callCount(), 2);
  const claimId = argsOf(contract.updateMany, 0).data.docusignEnvelopeId;
  const write = argsOf(contract.updateMany, 1);
  assert.equal(write.where.docusignEnvelopeId, claimId, "only this send's claim is touched");
  return write.data;
}

const RELEASED = { docusignEnvelopeId: null, docusignSendClaimedAt: null };
/**
 * The pending marker stays; the timestamp is backdated so recovery checks
 * DocuSign after the short recheck delay (not at once: a new envelope can lag
 * in DocuSign's search, and an empty search would release the claim).
 */
function assertKept(data: Record<string, unknown>) {
  assert.deepEqual(Object.keys(data), ["docusignSendClaimedAt"]);
  const staleAt = (data.docusignSendClaimedAt as Date).getTime() + staleAfterMs;
  assert.ok(staleAt > Date.now(), "not stale yet");
  assert.ok(staleAt <= Date.now() + recheckAfterMs, "stale within the recheck delay");
}

test("a failure before DocuSign is called releases the claim", async () => {
  let called = false;
  const data = await claimWriteAfter(
    {
      getPdf: async () => {
        throw new Error("S3 down");
      },
      createEnvelope: async () => {
        called = true;
        return { envelopeId: "env-1", status: "sent" };
      },
    },
    /S3 down/,
  );
  assert.equal(called, false);
  assert.deepEqual(data, RELEASED);
});

test("a failed DocuSign sign-in releases the claim: no envelope was requested", async () => {
  const data = await claimWriteAfter(
    {
      createEnvelope: async () => {
        throw new EnvelopeNotAttemptedError("consent_required");
      },
    },
    /consent_required/,
  );
  assert.deepEqual(data, RELEASED);
});

test("a 4xx from DocuSign releases the claim: the envelope was rejected", async () => {
  for (const status of [400, 401, 429]) {
    resetModels(contract);
    contract.findFirst.mock.mockImplementation(async () => ({
      id: "c1",
      signerEmail: null,
      docusignEnvelopeId: null,
      sentAt: null,
      s3Key: "k",
      s3Bucket: "b",
      title: "t",
    }));
    contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
    const data = await claimWriteAfter(
      {
        createEnvelope: async () => {
          throw httpError(status);
        },
      },
      /status code/,
    );
    assert.deepEqual(data, RELEASED, String(status));
  }
});

test("a 5xx keeps the claim: DocuSign may have created the envelope", async () => {
  const data = await claimWriteAfter(
    {
      createEnvelope: async () => {
        throw httpError(503);
      },
    },
    /503/,
  );
  assertKept(data);
});

test("a timeout or network error keeps the claim", async () => {
  const data = await claimWriteAfter(
    {
      createEnvelope: async () => {
        throw Object.assign(new Error("timeout of 60000ms exceeded"), { code: "ECONNABORTED" });
      },
    },
    /timeout/,
  );
  assertKept(data);
});

test("a response with no envelope id keeps the claim", async () => {
  const data = await claimWriteAfter(
    { createEnvelope: async () => ({ envelopeId: "", status: "sent" }) },
    /did not return an envelope ID/,
  );
  assertKept(data);
});
