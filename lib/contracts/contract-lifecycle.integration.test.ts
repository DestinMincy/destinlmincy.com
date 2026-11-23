import "dotenv/config";

import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";

import { resolveContractDownload } from "@/lib/contracts/downloads";
import {
  listTemplateStartingPoints,
  publishContractTemplateVersion,
} from "@/lib/contracts/queries";
import { resolveClientSigning } from "@/lib/contracts/signing";
import { prisma } from "@/lib/db/client";
import { completeSignedContract } from "@/lib/docusign/completion";
import { applyInProgressEnvelope } from "@/lib/docusign/progress";
import {
  reconcileContractStatus,
  type RecoveryDependencies,
} from "@/lib/docusign/recovery";
import { resendContract } from "@/lib/docusign/resend";
import type { ContractStatus } from "@/lib/generated/prisma/enums";
import { getPortalOverview, listPortalContractRows } from "@/lib/portal/queries";

/**
 * Contract lifecycle against a real database (Unit 17): CLIENT_SIGNED and the
 * signed dates, what a client may see, and the publish guard. DocuSign and S3
 * are injected fakes; nothing leaves the process.
 */

const slugPrefix = `contracts-lifecycle-${Date.now()}`;
const templateIds: string[] = [];

beforeEach(() => {
  process.env.AWS_REGION = "us-east-1";
  process.env.S3_PRIVATE_BUCKET = "contracts-test-bucket";
});

after(async () => {
  await prisma.clientRelationship.deleteMany({
    where: { slug: { startsWith: slugPrefix } },
  });
  await prisma.contractTemplate.deleteMany({ where: { id: { in: templateIds } } });
  await prisma.$disconnect();
});

async function relationship(suffix: string) {
  return prisma.clientRelationship.create({
    data: { name: `Lifecycle ${suffix}`, slug: `${slugPrefix}-${suffix}` },
  });
}

async function contract(
  clientRelationshipId: string,
  status: ContractStatus,
  overrides: Record<string, unknown> = {},
) {
  return prisma.contract.create({
    data: {
      clientRelationshipId,
      title: `${status} contract`,
      signerEmail: "signer@example.com",
      status,
      s3Key: `contracts/${clientRelationshipId}/${status}.pdf`,
      s3Bucket: "contracts-test-bucket",
      ...(status === "DRAFT" || status === "GENERATED"
        ? {}
        : { docusignEnvelopeId: `env-${clientRelationshipId}-${status}`, sentAt: new Date() }),
      ...overrides,
    },
  });
}

const PUBLISHABLE = {
  blocks: [{ id: "b1", type: "paragraph", content: "Terms for {{client}}", order: 0 }],
  variables: [{ key: "client", label: "Client", required: true }],
};

// ── Clients never see unsent contracts ───────────────────────────────────────

test("the portal lists only contracts that were sent", async () => {
  const rel = await relationship("portal");
  const statuses: ContractStatus[] = [
    "DRAFT",
    "GENERATED",
    "SENT_FOR_SIGNING",
    "CLIENT_SIGNED",
    "COMPLETE",
    "VOIDED",
  ];
  for (const status of statuses) await contract(rel.id, status);

  const rows = await listPortalContractRows(rel.id);

  assert.deepEqual(
    rows.map((row) => row.status).sort(),
    ["CLIENT_SIGNED", "COMPLETE", "SENT_FOR_SIGNING", "VOIDED"],
  );
  // The row shows the contract's own title.
  assert.ok(rows.every((row) => row.title === `${row.status} contract`));
});

test("a non-admin download of an unsent contract answers not-found; an admin's works", async () => {
  const rel = await relationship("download");
  const other = await relationship("download-other");

  for (const status of ["DRAFT", "GENERATED"] as const) {
    const unsent = await contract(rel.id, status);

    assert.deepEqual(
      await resolveContractDownload({
        contractId: unsent.id,
        kind: "generated",
        isAdmin: false,
        clientRelationshipId: rel.id,
      }),
      { status: "not-found" },
      `${status}: a member of the relationship must not learn it exists`,
    );
    assert.deepEqual(
      await resolveContractDownload({
        contractId: unsent.id,
        kind: "generated",
        isAdmin: true,
        clientRelationshipId: null,
      }),
      { status: "ok", key: unsent.s3Key },
      `${status}: admin access is unchanged`,
    );
  }

  const sent = await contract(rel.id, "SENT_FOR_SIGNING");
  assert.deepEqual(
    await resolveContractDownload({
      contractId: sent.id,
      kind: "generated",
      isAdmin: false,
      clientRelationshipId: rel.id,
    }),
    { status: "ok", key: sent.s3Key },
  );
  // Another relationship's member gets the same answer as for an unsent one.
  assert.deepEqual(
    await resolveContractDownload({
      contractId: sent.id,
      kind: "generated",
      isAdmin: false,
      clientRelationshipId: other.id,
    }),
    { status: "not-found" },
  );
});

// ── CLIENT_SIGNED ────────────────────────────────────────────────────────────

test("the client signing moves the contract to CLIENT_SIGNED and it cannot be downgraded", async () => {
  const rel = await relationship("signed");
  const sent = await contract(rel.id, "SENT_FOR_SIGNING");
  const signedAt = new Date("2026-11-20T15:04:05.000Z");

  const outcome = await applyInProgressEnvelope(sent.id, {
    docusignStatus: "sent",
    signer: { status: "completed", signedAt },
  });
  assert.equal(outcome, "CLIENT_SIGNED");

  let stored = await prisma.contract.findUniqueOrThrow({ where: { id: sent.id } });
  assert.equal(stored.status, "CLIENT_SIGNED");
  assert.deepEqual(stored.clientSignedAt, signedAt);

  // A late "sent", a "delivered" with no recipient data, and a redelivery
  // carrying a different signed time: none may move the status or the date.
  for (const update of [
    { docusignStatus: "sent", signer: null },
    { docusignStatus: "delivered", signer: { status: "sent", signedAt: null } },
    {
      docusignStatus: "delivered",
      signer: { status: "completed", signedAt: new Date("2026-12-01T00:00:00.000Z") },
    },
  ]) {
    assert.equal(await applyInProgressEnvelope(sent.id, update), "unchanged");
  }

  stored = await prisma.contract.findUniqueOrThrow({ where: { id: sent.id } });
  assert.equal(stored.status, "CLIENT_SIGNED");
  assert.deepEqual(stored.clientSignedAt, signedAt);
  assert.equal(stored.docusignStatus, "delivered", "the raw status still tracks DocuSign");
});

test("a CLIENT_SIGNED contract is not waiting on the client: no signing, no resend", async () => {
  const rel = await relationship("after-sign");
  const signed = await contract(rel.id, "CLIENT_SIGNED", {
    clientSignedAt: new Date("2026-11-20T15:04:05.000Z"),
  });

  // Portal "Review and sign" is refused for the signer themself.
  assert.deepEqual(
    await resolveClientSigning({
      contractId: signed.id,
      clientRelationshipId: rel.id,
      callerEmail: "signer@example.com",
    }),
    { status: "not-awaiting" },
  );

  // Resend never reaches DocuSign for someone who has already signed.
  let resent = 0;
  const result = await resendContract(rel.id, signed.id, {
    resendEnvelope: async () => {
      resent += 1;
    },
  });
  assert.deepEqual(result, { status: "not-out-for-signature" });
  assert.equal(resent, 0);

  // The portal shows the date they signed.
  const [row] = await listPortalContractRows(rel.id);
  assert.deepEqual(row?.signedAt, new Date("2026-11-20T15:04:05.000Z"));
});

test("Sync status reads the client signer through listRecipients", async () => {
  const rel = await relationship("sync");
  const sent = await contract(rel.id, "SENT_FOR_SIGNING");
  const signedAt = new Date("2026-11-21T09:00:00.000Z");
  const dependencies: RecoveryDependencies = {
    findEnvelopesForContract: async () => [],
    getEnvelopeStatus: async (envelopeId) => ({ envelopeId, status: "sent" }),
    getClientSigner: async () => ({ status: "completed", signedAt }),
  };

  assert.deepEqual(await reconcileContractStatus(rel.id, sent.id, dependencies), {
    status: "updated",
    contractStatus: "CLIENT_SIGNED",
    docusignStatus: "sent",
  });
  // Syncing again while DocuSign reports the same thing changes nothing.
  assert.deepEqual(await reconcileContractStatus(rel.id, sent.id, dependencies), {
    status: "updated",
    contractStatus: "CLIENT_SIGNED",
    docusignStatus: "sent",
  });

  const stored = await prisma.contract.findUniqueOrThrow({ where: { id: sent.id } });
  assert.equal(stored.status, "CLIENT_SIGNED");
  assert.deepEqual(stored.clientSignedAt, signedAt);
});

// ── Signed dates ─────────────────────────────────────────────────────────────

const archive = {
  downloadSignedPdf: async () => Buffer.from("%PDF-signed"),
  uploadToPrivateS3: async (key: string) => ({ bucket: "contracts-test-bucket", key }),
};

test("completion stores DocuSign's completed time and keeps the client's signed date", async () => {
  const rel = await relationship("complete");
  const clientSignedAt = new Date("2026-11-20T15:04:05.000Z");
  const completedAt = new Date("2026-11-22T10:00:00.000Z");
  const signed = await contract(rel.id, "CLIENT_SIGNED", { clientSignedAt });

  const result = await completeSignedContract(
    {
      contractId: signed.id,
      clientRelationshipId: rel.id,
      envelopeId: signed.docusignEnvelopeId!,
      docusignStatus: "completed",
      completedAt,
      // A different time in the completion payload must not replace it.
      clientSignedAt: new Date("2026-11-22T09:59:00.000Z"),
    },
    archive,
  );
  assert.equal(result.status, "completed");

  const stored = await prisma.contract.findUniqueOrThrow({ where: { id: signed.id } });
  assert.equal(stored.status, "COMPLETE");
  assert.deepEqual(stored.completedAt, completedAt);
  assert.deepEqual(stored.clientSignedAt, clientSignedAt);

  // The boards read these dates, not updatedAt.
  const [row] = await listPortalContractRows(rel.id);
  assert.deepEqual(row?.signedAt, completedAt);
  const overview = await getPortalOverview(rel.id);
  assert.deepEqual(overview.completedContracts[0]?.completedAt, completedAt);
  assert.equal(overview.completedContracts[0]?.title, "CLIENT_SIGNED contract");
});

test("completion fills the client's signed date when the signing notification was missed", async () => {
  const rel = await relationship("complete-missed");
  const sent = await contract(rel.id, "SENT_FOR_SIGNING");
  const clientSignedAt = new Date("2026-11-20T15:04:05.000Z");
  const before = Date.now();

  await completeSignedContract(
    {
      contractId: sent.id,
      clientRelationshipId: rel.id,
      envelopeId: sent.docusignEnvelopeId!,
      docusignStatus: "completed",
      clientSignedAt,
    },
    archive,
  );

  const stored = await prisma.contract.findUniqueOrThrow({ where: { id: sent.id } });
  assert.equal(stored.status, "COMPLETE");
  assert.deepEqual(stored.clientSignedAt, clientSignedAt);
  // No completed time in the notification: the archive time is stored.
  assert.ok(stored.completedAt && stored.completedAt.getTime() >= before - 1000);
});

// ── Publishing checks the template status ────────────────────────────────────

async function template(
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED",
  snapshot: unknown,
  name = `Lifecycle template ${templateIds.length}`,
) {
  const created = await prisma.contractTemplate.create({
    data: {
      name,
      status,
      versions: {
        create: { versionNumber: 1, snapshot: snapshot as object, publishedAt: null },
      },
    },
    include: { versions: true },
  });
  templateIds.push(created.id);
  return created;
}

test("an archived template with an unpublished version cannot be republished", async () => {
  const archived = await template("ARCHIVED", PUBLISHABLE);

  assert.deepEqual(await publishContractTemplateVersion(archived.id), {
    status: "not-draft",
  });

  const stored = await prisma.contractTemplate.findUniqueOrThrow({
    where: { id: archived.id },
    include: { versions: true },
  });
  assert.equal(stored.status, "ARCHIVED");
  assert.equal(stored.versions[0]?.publishedAt, null);
});

test("a draft that cannot be published yet is refused with its reasons and left a draft", async () => {
  const blocked = await template("DRAFT", {
    ...PUBLISHABLE,
    variables: [
      ...PUBLISHABLE.variables,
      { key: "startDate", label: "Start date", required: false },
    ],
  });

  assert.deepEqual(await publishContractTemplateVersion(blocked.id), {
    status: "blocked",
    reasons: ["“startDate” is defined but never used. Use it or remove it."],
  });

  const stored = await prisma.contractTemplate.findUniqueOrThrow({
    where: { id: blocked.id },
    include: { versions: true },
  });
  assert.equal(stored.status, "DRAFT");
  assert.equal(stored.versions[0]?.publishedAt, null);
});

test("a clean draft publishes, and a second publish does nothing", async () => {
  const draft = await template("DRAFT", PUBLISHABLE);

  const result = await publishContractTemplateVersion(draft.id);
  assert.deepEqual(result, {
    status: "published",
    versionId: draft.versions[0]!.id,
    versionNumber: 1,
  });
  const published = await prisma.contractTemplateVersion.findUniqueOrThrow({
    where: { id: draft.versions[0]!.id },
  });
  assert.ok(published.publishedAt);

  assert.deepEqual(await publishContractTemplateVersion(draft.id), {
    status: "not-draft",
  });
  const again = await prisma.contractTemplateVersion.findUniqueOrThrow({
    where: { id: draft.versions[0]!.id },
  });
  assert.deepEqual(again.publishedAt, published.publishedAt);
});

test("Start from offers each live template's latest version, published first", async () => {
  const unique = `${slugPrefix}-start`;
  const published = await template("DRAFT", PUBLISHABLE, `${unique} published`);
  await publishContractTemplateVersion(published.id);
  // A newer draft on top of the published version: the copy is still v1.
  await prisma.contractTemplateVersion.create({
    data: { contractTemplateId: published.id, versionNumber: 2, snapshot: PUBLISHABLE },
  });
  const neverPublished = await template("DRAFT", PUBLISHABLE, `${unique} draft`);
  await template("ARCHIVED", PUBLISHABLE, `${unique} archived`);

  const points = (await listTemplateStartingPoints()).filter((point) =>
    point.templateName.startsWith(unique),
  );

  assert.deepEqual(points, [
    {
      versionId: neverPublished.versions[0]!.id,
      templateName: `${unique} draft`,
      versionNumber: 1,
    },
    {
      versionId: published.versions[0]!.id,
      templateName: `${unique} published`,
      versionNumber: 1,
    },
  ]);
});
