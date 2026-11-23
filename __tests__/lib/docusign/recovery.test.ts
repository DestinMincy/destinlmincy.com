import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * Recovery for interrupted DocuSign sends and lost Connect notifications.
 *
 * The invariant these tests exist to protect: a stale send claim is never
 * released without first asking DocuSign whether an envelope was created.
 * Releasing on an unverified assumption is what would produce a duplicate
 * envelope, which is exactly what the claim mechanism prevents.
 */
const contract = prismaModel("findFirst", "updateMany");

const completeSignedContract = mock.fn<
  (...args: unknown[]) => Promise<{ status: string }>
>(async () => ({ status: "completed" }));

mock.module("@/lib/db/client", {
  namedExports: { prisma: { contract } },
});

mock.module("@/lib/docusign/completion", {
  namedExports: { completeSignedContract },
});

type Recovery = typeof import("@/lib/docusign/recovery");

let recoverInterruptedSend: Recovery["recoverInterruptedSend"];
let reconcileContractStatus: Recovery["reconcileContractStatus"];
let mapEnvelopeStatus: Recovery["mapEnvelopeStatus"];
let SEND_CLAIM_STALE_AFTER_MS: Recovery["SEND_CLAIM_STALE_AFTER_MS"];

before(async () => {
  ({
    recoverInterruptedSend,
    reconcileContractStatus,
    mapEnvelopeStatus,
    SEND_CLAIM_STALE_AFTER_MS,
  } = await import("@/lib/docusign/recovery"));
});

beforeEach(() => {
  resetModels(contract);
  completeSignedContract.mock.resetCalls();
  completeSignedContract.mock.mockImplementation(async () => ({
    status: "completed",
  }));
});

const NOW = new Date("2026-06-15T12:00:00.000Z");

function pendingContract(overrides: Record<string, unknown> = {}) {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "DRAFT",
    docusignEnvelopeId: "pending:claim-abc",
    // Well past the staleness window by default.
    docusignSendClaimedAt: new Date(
      NOW.getTime() - SEND_CLAIM_STALE_AFTER_MS - 1000,
    ),
    sentAt: null,
    ...overrides,
  }));
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
}

function deps(
  overrides: Partial<Parameters<Recovery["recoverInterruptedSend"]>[2]> = {},
): Parameters<Recovery["recoverInterruptedSend"]>[2] {
  return {
    findEnvelopesForContract: async () => [],
    getEnvelopeStatus: async () => ({ envelopeId: "env-1", status: "sent" }),
    ...overrides,
  };
}

// ── Interrupted send recovery ────────────────────────────────────────────────

test("a contract with no pending claim has nothing to recover", async () => {
  pendingContract({ docusignEnvelopeId: "env-real-1" });

  const result = await recoverInterruptedSend("rel-1", "c1", deps(), NOW);

  assert.deepEqual(result, { status: "not-pending" });
  assert.equal(contract.updateMany.mock.callCount(), 0);
});

test("a missing contract is reported rather than recovered", async () => {
  contract.findFirst.mock.mockImplementation(async () => null);

  const result = await recoverInterruptedSend("rel-1", "c1", deps(), NOW);

  assert.deepEqual(result, { status: "contract-missing" });
});

test("recovery is scoped to the admin's relationship", async () => {
  pendingContract();

  await recoverInterruptedSend("rel-1", "c1", deps(), NOW);

  assert.deepEqual(argsOf(contract.findFirst).where, {
    id: "c1",
    clientRelationshipId: "rel-1",
  });
});

test("a fresh claim is left alone: the send may still be running", async () => {
  const claimedAt = new Date(NOW.getTime() - 1000);
  pendingContract({ docusignSendClaimedAt: claimedAt });
  let asked = false;

  const result = await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async () => {
        asked = true;
        return [];
      },
    }),
    NOW,
  );

  assert.deepEqual(result, { status: "claim-active", claimedAt });
  assert.equal(asked, false, "a live send must not be probed or disturbed");
  assert.equal(contract.updateMany.mock.callCount(), 0);
});

test("a stale claim adopts the envelope DocuSign actually created", async () => {
  pendingContract();

  const result = await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async () => [
        { envelopeId: "env-created-1", status: "delivered" },
      ],
    }),
    NOW,
  );

  assert.deepEqual(result, {
    status: "envelope-adopted",
    envelopeId: "env-created-1",
    docusignStatus: "delivered",
  });

  const write = argsOf(contract.updateMany);
  assert.deepEqual(write.data, {
    docusignEnvelopeId: "env-created-1",
    docusignStatus: "delivered",
    status: "SENT_FOR_SIGNING",
    docusignSendClaimedAt: null,
    // First send to DocuSign (Unit 17 R6): the Today wait starts here.
    sentAt: NOW,
  });
  // Conditional on the claim, so a concurrent finalize is not clobbered.
  assert.equal(write.where.docusignEnvelopeId, "pending:claim-abc");
});

test("adopting an envelope keeps an existing first-sent time", async () => {
  const firstSent = new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000);
  pendingContract({ sentAt: firstSent });

  await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async () => [
        { envelopeId: "env-created-1", status: "sent" },
      ],
    }),
    NOW,
  );

  assert.equal("sentAt" in argsOf(contract.updateMany).data, false);
});

test("the claim is released only when DocuSign confirms no envelope exists", async () => {
  pendingContract();

  const result = await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({ findEnvelopesForContract: async () => [] }),
    NOW,
  );

  assert.deepEqual(result, { status: "claim-released" });
  const write = argsOf(contract.updateMany);
  assert.deepEqual(write.data, {
    docusignEnvelopeId: null,
    docusignSendClaimedAt: null,
  });
  assert.equal(write.where.docusignEnvelopeId, "pending:claim-abc");
});

test("a failed DocuSign lookup never releases the claim", async () => {
  pendingContract();

  await assert.rejects(
    () =>
      recoverInterruptedSend(
        "rel-1",
        "c1",
        deps({
          findEnvelopesForContract: async () => {
            throw new Error("DocuSign unreachable");
          },
        }),
        NOW,
      ),
    /DocuSign unreachable/,
  );

  assert.equal(
    contract.updateMany.mock.callCount(),
    0,
    "releasing the claim here would allow a duplicate envelope",
  );
});

test("more than one envelope is reported as ambiguous and changes nothing", async () => {
  pendingContract();

  const result = await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async () => [
        { envelopeId: "env-a", status: "sent" },
        { envelopeId: "env-b", status: "sent" },
      ],
    }),
    NOW,
  );

  assert.deepEqual(result, {
    status: "ambiguous",
    envelopeIds: ["env-a", "env-b"],
  });
  assert.equal(
    contract.updateMany.mock.callCount(),
    0,
    "picking one arbitrarily could archive the wrong document",
  );
});

test("a claim that lost its race reports not-pending instead of double-writing", async () => {
  pendingContract();
  // A concurrent finalize already replaced the claim.
  contract.updateMany.mock.mockImplementation(async () => ({ count: 0 }));

  const result = await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async () => [
        { envelopeId: "env-created-1", status: "sent" },
      ],
    }),
    NOW,
  );

  assert.deepEqual(result, { status: "not-pending" });
});

test("a claim with no timestamp is treated as stale", async () => {
  pendingContract({ docusignSendClaimedAt: null });

  const result = await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({ findEnvelopesForContract: async () => [] }),
    NOW,
  );

  assert.deepEqual(result, { status: "claim-released" });
});

// ── Status reconciliation ────────────────────────────────────────────────────

test("the reconciliation mapping matches the webhook's", () => {
  assert.equal(mapEnvelopeStatus("sent"), "SENT_FOR_SIGNING");
  assert.equal(mapEnvelopeStatus("Delivered"), "SENT_FOR_SIGNING");
  assert.equal(mapEnvelopeStatus("completed"), "COMPLETE");
  assert.equal(mapEnvelopeStatus("voided"), "VOIDED");
  assert.equal(mapEnvelopeStatus("declined"), "VOIDED");
  assert.equal(mapEnvelopeStatus("created"), null);
});

test("a contract that was never sent cannot be reconciled", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "DRAFT",
    docusignEnvelopeId: null,
  }));

  const result = await reconcileContractStatus("rel-1", "c1", deps());

  assert.deepEqual(result, { status: "not-sent" });
});

test("a contract still holding a claim is sent to send recovery first", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "DRAFT",
    docusignEnvelopeId: "pending:claim-abc",
  }));

  const result = await reconcileContractStatus("rel-1", "c1", deps());

  assert.deepEqual(result, { status: "send-pending" });
});

test("a COMPLETE contract is never regressed by reconciliation", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "COMPLETE",
    docusignEnvelopeId: "env-1",
  }));
  let asked = false;

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => {
        asked = true;
        return { envelopeId: "env-1", status: "sent" };
      },
    }),
  );

  assert.deepEqual(result, {
    status: "already-final",
    contractStatus: "COMPLETE",
  });
  assert.equal(asked, false);
  assert.equal(contract.updateMany.mock.callCount(), 0);
});

test("a VOIDED contract is also left final", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "VOIDED",
    docusignEnvelopeId: "env-1",
  }));

  const result = await reconcileContractStatus("rel-1", "c1", deps());

  assert.deepEqual(result, {
    status: "already-final",
    contractStatus: "VOIDED",
  });
});

test("a declined envelope voids the contract", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
  }));
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({
        envelopeId: "env-1",
        status: "declined",
      }),
    }),
  );

  assert.deepEqual(result, {
    status: "updated",
    contractStatus: "VOIDED",
    docusignStatus: "declined",
  });
  // The write re-checks the terminal guard, closing the read/write gap.
  assert.deepEqual(argsOf(contract.updateMany).where.status, {
    notIn: ["COMPLETE", "VOIDED"],
  });
});

test("an unmapped envelope status stores only the raw status", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
  }));
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({
        envelopeId: "env-1",
        status: "created",
      }),
    }),
  );

  assert.deepEqual(result, { status: "unmapped", docusignStatus: "created" });
  assert.deepEqual(argsOf(contract.updateMany).data, {
    docusignStatus: "created",
  });
});

test("a completed envelope completes only through signed-PDF archival", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
  }));

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({
        envelopeId: "env-1",
        status: "completed",
      }),
      completion: {
        downloadSignedPdf: async () => Buffer.from("%PDF"),
        uploadToPrivateS3: async (key: string) => ({ bucket: "b", key }),
      },
    }),
  );

  assert.deepEqual(result, { status: "completed" });
  assert.equal(
    completeSignedContract.mock.callCount(),
    1,
    "COMPLETE must be written by the archival path, not here",
  );
  assert.equal(
    contract.updateMany.mock.callCount(),
    0,
    "reconciliation must not write COMPLETE itself",
  );
});

test("a failed archive leaves the contract open", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
  }));
  completeSignedContract.mock.mockImplementation(async () => ({
    status: "archive-failed",
  }));

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({
        envelopeId: "env-1",
        status: "completed",
      }),
      completion: {
        downloadSignedPdf: async () => Buffer.from("%PDF"),
        uploadToPrivateS3: async (key: string) => ({ bucket: "b", key }),
      },
    }),
  );

  assert.equal(result.status, "archive-incomplete");
  assert.equal(contract.updateMany.mock.callCount(), 0);
});

test("a completed envelope with no archival dependencies does not complete", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
  }));

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({
        envelopeId: "env-1",
        status: "completed",
      }),
    }),
  );

  assert.equal(result.status, "archive-incomplete");
  assert.equal(completeSignedContract.mock.callCount(), 0);
});
