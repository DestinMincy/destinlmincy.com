import "dotenv/config";

import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { after, test } from "node:test";

import { prisma } from "@/lib/db/client";
import type { SendEnvelopeOptions } from "@/lib/docusign/client";
import { resendContract } from "./resend";
import {
  AMBIGUOUS_SEND_RECHECK_AFTER_MS,
  SEND_CLAIM_STALE_AFTER_MS,
  sendContractToDocuSign,
  type SendContractDependencies,
} from "./workflow";

const slugPrefix = `factory002-send-${Date.now()}`;
// Templates are global, so deleting the relationships no longer removes them.
const templateIds: string[] = [];

after(async () => {
  await prisma.clientRelationship.deleteMany({
    where: { slug: { startsWith: slugPrefix } },
  });
  await prisma.contractTemplate.deleteMany({ where: { id: { in: templateIds } } });
  await prisma.$disconnect();
});

async function generatedContract(suffix: string) {
  const relationship = await prisma.clientRelationship.create({
    data: { name: `Send ${suffix}`, slug: `${slugPrefix}-${suffix}` },
  });
  const template = await prisma.contractTemplate.create({
    data: {
      name: "Services agreement",
      status: "PUBLISHED",
      versions: {
        create: {
          versionNumber: 1,
          snapshot: { blocks: [], variables: [] },
          publishedAt: new Date(),
        },
      },
    },
    include: { versions: true },
  });
  templateIds.push(template.id);
  const contract = await prisma.contract.create({
    data: {
      clientRelationshipId: relationship.id,
      contractTemplateVersionId: template.versions[0]!.id,
      signerEmail: `client-${suffix}@example.com`,
      status: "DRAFT",
      s3Key: `contracts/${relationship.id}/${suffix}.pdf`,
      s3Bucket: "factory002-test-bucket",
    },
  });
  return { relationship, contract };
}

function dependencies(
  createEnvelope: SendContractDependencies["createEnvelope"],
): SendContractDependencies {
  return {
    createEnvelope,
    getPdf: async () => Buffer.from("%PDF-1.7\n"),
    admin: { email: "admin@example.com", name: "Admin" },
    webhookUrl: "https://example.com/api/webhooks/docusign",
  };
}

test("two concurrent sends of one contract create exactly one envelope", async () => {
  const { relationship, contract } = await generatedContract("race");

  const created: SendEnvelopeOptions[] = [];
  const createEnvelope = async (options: SendEnvelopeOptions) => {
    created.push(options);
    // Hold the provider call open so the second send overlaps the first.
    await delay(150);
    return { envelopeId: "env-race-1", status: "sent" };
  };

  const results = await Promise.all([
    sendContractToDocuSign(relationship.id, contract.id, dependencies(createEnvelope)),
    sendContractToDocuSign(relationship.id, contract.id, dependencies(createEnvelope)),
  ]);

  assert.equal(created.length, 1, "the provider must be called exactly once");
  assert.deepEqual(
    results.map(({ status }) => status).sort(),
    ["already-sent", "sent"],
  );

  const stored = await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
  assert.equal(stored.docusignEnvelopeId, "env-race-1");
  assert.equal(stored.status, "SENT_FOR_SIGNING");
  assert.ok(stored.sentAt, "the first send stamps sentAt");
});

test("an unanswered send keeps its claim, so a second send cannot duplicate the envelope", async () => {
  const { relationship, contract } = await generatedContract("unanswered");

  await assert.rejects(
    sendContractToDocuSign(
      relationship.id,
      contract.id,
      dependencies(async () => {
        throw new Error("timeout of 60000ms exceeded");
      }),
    ),
    /timeout/,
  );

  const kept = await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
  assert.match(kept.docusignEnvelopeId ?? "", /^pending:/, "the claim must be kept");
  // Backdated: recovery checks DocuSign after the short recheck delay, not
  // straight away (a new envelope can lag in DocuSign's search).
  const staleAt = kept.docusignSendClaimedAt!.getTime() + SEND_CLAIM_STALE_AFTER_MS;
  assert.ok(staleAt > Date.now(), "not stale yet");
  assert.ok(staleAt <= Date.now() + AMBIGUOUS_SEND_RECHECK_AFTER_MS, "stale within the recheck delay");
  assert.equal(kept.sentAt, null);

  let calls = 0;
  const again = await sendContractToDocuSign(
    relationship.id,
    contract.id,
    dependencies(async () => {
      calls += 1;
      return { envelopeId: "env-duplicate", status: "sent" };
    }),
  );
  assert.deepEqual(again, { status: "already-sent" });
  assert.equal(calls, 0);
});

test("a request DocuSign rejected releases the claim so a later send succeeds", async () => {
  const { relationship, contract } = await generatedContract("retry");

  await assert.rejects(
    sendContractToDocuSign(
      relationship.id,
      contract.id,
      dependencies(async () => {
        throw Object.assign(new Error("DocuSign rejected the envelope"), {
          response: { status: 400 },
        });
      }),
    ),
    /DocuSign rejected the envelope/,
  );

  const released = await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
  assert.equal(released.docusignEnvelopeId, null, "the pending claim must be released");
  assert.equal(released.status, "DRAFT");
  assert.equal(released.sentAt, null, "a failed send is not a send");

  let calls = 0;
  const retried = await sendContractToDocuSign(
    relationship.id,
    contract.id,
    dependencies(async () => {
      calls += 1;
      return { envelopeId: "env-retry-1", status: "sent" };
    }),
  );

  assert.deepEqual(retried, { status: "sent", envelopeId: "env-retry-1" });
  assert.equal(calls, 1);
  const sent = await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
  assert.equal(sent.docusignEnvelopeId, "env-retry-1");
  assert.ok(sent.sentAt);
});

// ── Resend and the 24-hour rule (Unit 17 R6) ─────────────────────────────────

async function sentContract(suffix: string) {
  const { relationship, contract } = await generatedContract(suffix);
  await sendContractToDocuSign(
    relationship.id,
    contract.id,
    dependencies(async () => ({ envelopeId: `env-${suffix}`, status: "sent" })),
  );
  return { relationship, contract };
}

test("two concurrent resends reach DocuSign once; a third inside 24 hours is refused", async () => {
  const { relationship, contract } = await sentContract("resend-race");
  const sentAt = (await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } })).sentAt;

  const resent: string[] = [];
  const resendEnvelope = async (envelopeId: string) => {
    resent.push(envelopeId);
    await delay(100);
  };

  const results = await Promise.all([
    resendContract(relationship.id, contract.id, { resendEnvelope }),
    resendContract(relationship.id, contract.id, { resendEnvelope }),
  ]);
  assert.equal(resent.length, 1, "DocuSign must be asked exactly once");
  assert.deepEqual(results.map((r) => r.status).sort(), ["cooling-down", "resent"]);

  const later = await resendContract(
    relationship.id,
    contract.id,
    { resendEnvelope },
    new Date(Date.now() + 23 * 60 * 60 * 1000),
  );
  assert.equal(later.status, "cooling-down");
  assert.equal(resent.length, 1);

  const stored = await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
  assert.equal(stored.reminderCount, 1);
  assert.ok(stored.lastReminderAt);
  assert.equal(stored.sentAt?.getTime(), sentAt?.getTime(), "a resend never moves sentAt");

  const nextDay = await resendContract(
    relationship.id,
    contract.id,
    { resendEnvelope },
    new Date(Date.now() + 25 * 60 * 60 * 1000),
  );
  assert.equal(nextDay.status, "resent");
  assert.equal(resent.length, 2);
  const again = await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
  assert.equal(again.reminderCount, 2);
});

test("a DocuSign failure on resend rolls the claim back", async () => {
  const { relationship, contract } = await sentContract("resend-fail");

  await assert.rejects(
    resendContract(relationship.id, contract.id, {
      resendEnvelope: async () => {
        throw new Error("DocuSign is down");
      },
    }),
    /DocuSign is down/,
  );

  const stored = await prisma.contract.findUniqueOrThrow({ where: { id: contract.id } });
  assert.equal(stored.reminderCount, 0);
  assert.equal(stored.lastReminderAt, null);

  const retried = await resendContract(relationship.id, contract.id, {
    resendEnvelope: async () => undefined,
  });
  assert.equal(retried.status, "resent");
});

test("a contract not out for signature cannot be resent", async () => {
  const { relationship, contract } = await generatedContract("resend-draft");
  const result = await resendContract(relationship.id, contract.id, {
    resendEnvelope: async () => {
      throw new Error("must not be called");
    },
  });
  assert.deepEqual(result, { status: "not-out-for-signature" });
});

test("payment gate reminder columns accept the writes the gate actions make", async () => {
  const relationship = await prisma.clientRelationship.create({
    data: { name: "Gate reminders", slug: `${slugPrefix}-gate` },
  });
  const firstRequestedAt = new Date(Date.now() - 60_000);
  const gate = await prisma.paymentGate.create({
    data: {
      clientRelationshipId: relationship.id,
      label: "Deposit",
      status: "ATTACHED",
      stripeUrl: "https://invoice.stripe.com/i/test",
      firstRequestedAt,
    },
  });
  // markFirstRequested in lib/payment-gates/actions.ts: written only while null.
  const again = await prisma.paymentGate.updateMany({
    where: { id: gate.id, clientRelationshipId: relationship.id, firstRequestedAt: null },
    data: { firstRequestedAt: new Date() },
  });
  assert.equal(again.count, 0);
  const stored = await prisma.paymentGate.findUniqueOrThrow({ where: { id: gate.id } });
  assert.equal(stored.firstRequestedAt?.getTime(), firstRequestedAt.getTime());
  assert.equal(stored.reminderCount, 0);
  assert.equal(stored.lastReminderAt, null);
});

test("a send for another relationship's contract finds nothing", async () => {
  const { contract } = await generatedContract("scope");
  const other = await prisma.clientRelationship.create({
    data: { name: "Other", slug: `${slugPrefix}-other` },
  });

  const result = await sendContractToDocuSign(
    other.id,
    contract.id,
    dependencies(async () => {
      throw new Error("must not be called");
    }),
  );

  assert.deepEqual(result, { status: "contract-missing" });
});
