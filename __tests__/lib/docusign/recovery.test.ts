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

const notifyContractSent = mock.fn<
  (clientRelationshipId: string, contractId: string) => Promise<unknown>
>(async () => ({ status: "sent" }));

mock.module("@/lib/notifications/events", {
  namedExports: { notifyContractSent },
});

type Recovery = typeof import("@/lib/docusign/recovery");

let recoverInterruptedSend: Recovery["recoverInterruptedSend"];
let reconcileContractStatus: Recovery["reconcileContractStatus"];
let mapEnvelopeStatus: Recovery["mapEnvelopeStatus"];
let checkSendStatus: Recovery["checkSendStatus"];
let SEND_CLAIM_STALE_AFTER_MS: Recovery["SEND_CLAIM_STALE_AFTER_MS"];

before(async () => {
  ({
    recoverInterruptedSend,
    reconcileContractStatus,
    mapEnvelopeStatus,
    checkSendStatus,
    SEND_CLAIM_STALE_AFTER_MS,
  } = await import("@/lib/docusign/recovery"));
});

beforeEach(() => {
  resetModels(contract);
  completeSignedContract.mock.resetCalls();
  notifyContractSent.mock.resetCalls();
  completeSignedContract.mock.mockImplementation(async () => ({
    status: "completed",
  }));
});

const NOW = new Date("2026-06-15T12:00:00.000Z");
const CREATED_AT = new Date("2026-06-01T09:00:00.000Z");

function pendingContract(overrides: Record<string, unknown> = {}) {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "DRAFT",
    docusignEnvelopeId: "pending:claim-abc",
    // Well past the staleness window by default.
    docusignSendClaimedAt: new Date(
      NOW.getTime() - SEND_CLAIM_STALE_AFTER_MS - 1000,
    ),
    createdAt: CREATED_AT,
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
    getClientSigner: async () => ({ status: "sent", signedAt: null }),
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

test("a claim with no timestamp (a send that failed without an answer) is checked at once", async () => {
  pendingContract({ docusignSendClaimedAt: null });
  const searches: Date[] = [];

  const result = await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async (_contractId, claimedAt) => {
        searches.push(claimedAt);
        return [{ envelopeId: "env-created-1", status: "sent" }];
      },
    }),
    NOW,
  );

  assert.equal(result.status, "envelope-adopted");
  // No claim time, so the search is bounded by the contract's creation.
  assert.deepEqual(searches, [CREATED_AT]);
});

test("the DocuSign search is bounded by the claim time", async () => {
  const claimedAt = new Date(NOW.getTime() - SEND_CLAIM_STALE_AFTER_MS - 1000);
  pendingContract({ docusignSendClaimedAt: claimedAt });
  const searches: Date[] = [];

  await recoverInterruptedSend(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async (_contractId, since) => {
        searches.push(since);
        return [];
      },
    }),
    NOW,
  );

  assert.deepEqual(searches, [claimedAt]);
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

// ── The client signer decides between SENT_FOR_SIGNING and CLIENT_SIGNED ─────

function sentContract(overrides: Record<string, unknown> = {}) {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    status: "SENT_FOR_SIGNING",
    docusignEnvelopeId: "env-1",
    sentAt: new Date("2026-06-01T00:00:00.000Z"),
    ...overrides,
  }));
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
}

test("an envelope still out for signature whose client has signed becomes CLIENT_SIGNED", async () => {
  sentContract();
  const signedAt = new Date("2026-06-10T08:30:00.000Z");
  const asked: string[] = [];

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({ envelopeId: "env-1", status: "sent" }),
      getClientSigner: async (envelopeId) => {
        asked.push(envelopeId);
        return { status: "completed", signedAt };
      },
    }),
  );

  assert.deepEqual(result, {
    status: "updated",
    contractStatus: "CLIENT_SIGNED",
    docusignStatus: "sent",
  });
  assert.deepEqual(asked, ["env-1"], "the recipient is read through listRecipients");
  assert.deepEqual(argsOf(contract.updateMany).data, {
    status: "CLIENT_SIGNED",
    docusignStatus: "sent",
    clientSignedAt: signedAt,
  });
});

test("an envelope the client has not signed stays SENT_FOR_SIGNING", async () => {
  sentContract();

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({ envelopeId: "env-1", status: "delivered" }),
      getClientSigner: async () => ({ status: "delivered", signedAt: null }),
    }),
  );

  assert.deepEqual(result, {
    status: "updated",
    contractStatus: "SENT_FOR_SIGNING",
    docusignStatus: "delivered",
  });
  assert.deepEqual(argsOf(contract.updateMany).where.status, {
    notIn: ["COMPLETE", "VOIDED", "CLIENT_SIGNED"],
  });
});

test("reconciliation never walks CLIENT_SIGNED back to SENT_FOR_SIGNING", async () => {
  sentContract({ status: "CLIENT_SIGNED" });
  // The guarded status write matches nothing for a CLIENT_SIGNED row.
  contract.updateMany.mock.mockImplementation(async (args: unknown) => {
    const where = (args as { where: { status: unknown } }).where;
    return { count: where.status === "CLIENT_SIGNED" ? 1 : 0 };
  });

  const result = await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({ envelopeId: "env-1", status: "sent" }),
      // DocuSign momentarily reporting the signer as not done.
      getClientSigner: async () => ({ status: "sent", signedAt: null }),
    }),
  );

  assert.deepEqual(result, {
    status: "updated",
    contractStatus: "CLIENT_SIGNED",
    docusignStatus: "sent",
  });
  for (const call of contract.updateMany.mock.calls) {
    const args = call.arguments[0] as { where: { status: unknown }; data: Record<string, unknown> };
    if (args.where.status === "CLIENT_SIGNED") {
      assert.deepEqual(Object.keys(args.data), ["docusignStatus"]);
    }
  }
});

test("a failed recipient read changes nothing", async () => {
  sentContract();

  await assert.rejects(
    reconcileContractStatus(
      "rel-1",
      "c1",
      deps({
        getClientSigner: async () => {
          throw new Error("DocuSign is down");
        },
      }),
    ),
  );
  assert.equal(contract.updateMany.mock.callCount(), 0);
});

test("a completed envelope passes DocuSign's dates to archival", async () => {
  sentContract({ status: "CLIENT_SIGNED" });
  const completedAt = new Date("2026-06-12T10:00:00.000Z");
  const signedAt = new Date("2026-06-10T08:30:00.000Z");

  await reconcileContractStatus(
    "rel-1",
    "c1",
    deps({
      getEnvelopeStatus: async () => ({
        envelopeId: "env-1",
        status: "completed",
        completedAt,
      }),
      getClientSigner: async () => ({ status: "completed", signedAt }),
      completion: {
        downloadSignedPdf: async () => Buffer.from("%PDF"),
        uploadToPrivateS3: async (key: string) => ({ bucket: "b", key }),
      },
    }),
  );

  const [envelope] = completeSignedContract.mock.calls[0]?.arguments ?? [];
  assert.deepEqual(envelope, {
    contractId: "c1",
    clientRelationshipId: "rel-1",
    envelopeId: "env-1",
    docusignStatus: "completed",
    completedAt,
    clientSignedAt: signedAt,
  });
});

// ── A recovered send still emails the signer, once ───────────────────────────

test("adopting an envelope sends the contract-sent email exactly once", async () => {
  pendingContract();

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

  assert.equal(notifyContractSent.mock.callCount(), 1);
  assert.deepEqual(notifyContractSent.mock.calls[0]?.arguments, ["rel-1", "c1"]);
});

test("a recovery that loses the adoption race sends no email", async () => {
  pendingContract();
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
  assert.equal(notifyContractSent.mock.callCount(), 0);
});

test("adopting an envelope for a contract already sent once sends no second email", async () => {
  pendingContract({ sentAt: new Date("2026-06-01T00:00:00.000Z") });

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

  assert.equal(notifyContractSent.mock.callCount(), 0);
});

test("releasing a claim sends no email", async () => {
  pendingContract();

  const result = await recoverInterruptedSend("rel-1", "c1", deps(), NOW);

  assert.deepEqual(result, { status: "claim-released" });
  assert.equal(notifyContractSent.mock.callCount(), 0);
});

// ── A19 "Check status" ───────────────────────────────────────────────────────

test("check status: nothing stored and nothing at DocuSign means it is safe to send", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    docusignEnvelopeId: null,
    sentAt: null,
  }));

  const result = await checkSendStatus("rel-1", "c1", deps(), NOW);

  assert.deepEqual(result, { kind: "no-envelope" });
  assert.equal(contract.updateMany.mock.callCount(), 0);
});

test("check status: an envelope DocuSign created for an unrecorded send is adopted", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    docusignEnvelopeId: null,
    sentAt: null,
  }));
  contract.updateMany.mock.mockImplementation(async () => ({ count: 1 }));

  const result = await checkSendStatus(
    "rel-1",
    "c1",
    deps({
      findEnvelopesForContract: async () => [
        { envelopeId: "env-lost-1", status: "sent" },
      ],
    }),
    NOW,
  );

  assert.deepEqual(result, {
    kind: "adopted",
    envelopeId: "env-lost-1",
    docusignStatus: "sent",
  });
  const write = argsOf(contract.updateMany);
  // Conditional on the empty envelope id, so a concurrent send keeps its claim.
  assert.deepEqual(write.where, {
    id: "c1",
    clientRelationshipId: "rel-1",
    docusignEnvelopeId: null,
  });
  assert.equal(write.data.status, "SENT_FOR_SIGNING");
  assert.deepEqual(write.data.sentAt, NOW);
  assert.equal(notifyContractSent.mock.callCount(), 1);
});

test("check status: two envelopes are reported, never adopted", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    docusignEnvelopeId: null,
    sentAt: null,
  }));

  const result = await checkSendStatus(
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

  assert.deepEqual(result, { kind: "ambiguous", envelopeIds: ["env-a", "env-b"] });
  assert.equal(contract.updateMany.mock.callCount(), 0);
});

test("check status: a failed DocuSign lookup propagates", async () => {
  contract.findFirst.mock.mockImplementation(async () => ({
    id: "c1",
    docusignEnvelopeId: null,
    sentAt: null,
  }));

  await assert.rejects(
    checkSendStatus(
      "rel-1",
      "c1",
      deps({
        findEnvelopesForContract: async () => {
          throw new Error("DocuSign is down");
        },
      }),
      NOW,
    ),
  );
});

test("check status: a pending claim goes through send recovery", async () => {
  pendingContract();

  const result = await checkSendStatus("rel-1", "c1", deps(), NOW);

  assert.deepEqual(result, {
    kind: "recovered",
    result: { status: "claim-released" },
  });
});

test("check status: a stored envelope is reconciled", async () => {
  sentContract();

  const result = await checkSendStatus("rel-1", "c1", deps(), NOW);

  assert.equal(result.kind, "reconciled");
});
