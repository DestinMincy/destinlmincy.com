import "dotenv/config";

import assert from "node:assert/strict";
import { after, test } from "node:test";

import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { TemplateSnapshot } from "./types";
import {
  publishContractTemplateVersion,
  saveContractTemplateDraftSnapshot,
  updateContractTemplateDraft,
} from "./queries";

const slugPrefix = `factory002-draft-${Date.now()}`;
const namePrefix = `factory002-draft-${Date.now()}`;

after(async () => {
  // Contracts cascade with their relationship; templates are global, so they
  // are removed by name once nothing references their versions.
  await prisma.clientRelationship.deleteMany({
    where: { slug: { startsWith: slugPrefix } },
  });
  await prisma.contractTemplate.deleteMany({
    where: { name: { startsWith: namePrefix } },
  });
  await prisma.$disconnect();
});

function snapshotWith(content: string): TemplateSnapshot {
  return {
    blocks: [{ id: "b1", type: "paragraph", content: `${content} for {{projectName}}`, order: 0 }],
    variables: [{ key: "projectName", label: "Project name", required: true }],
  };
}

test("a draft save carrying a stale token is rejected without overwriting", async () => {
  const template = await prisma.contractTemplate.create({
    data: {
      name: `${namePrefix} Services agreement`,
      status: "DRAFT",
      versions: {
        create: { versionNumber: 1, snapshot: { blocks: [], variables: [] } },
      },
    },
  });

  // Two editors open the same draft and load the same token.
  const loadedToken = template.updatedAt;

  const first = await saveContractTemplateDraftSnapshot(
    template.id,
    snapshotWith("First editor"),
    loadedToken,
  );
  assert.equal(first.status, "saved");

  const second = await saveContractTemplateDraftSnapshot(
    template.id,
    snapshotWith("Second editor"),
    loadedToken,
  );
  assert.deepEqual(second, { status: "stale" });

  const draft = await prisma.contractTemplateVersion.findFirstOrThrow({
    where: { contractTemplateId: template.id, publishedAt: null },
  });
  assert.deepEqual(draft.snapshot, snapshotWith("First editor"));

  // The first editor keeps saving with the token its last save returned.
  assert.equal(first.status === "saved" && typeof first.concurrencyToken, "string");
  if (first.status !== "saved") return;
  const again = await saveContractTemplateDraftSnapshot(
    template.id,
    snapshotWith("First editor, second save"),
    new Date(first.concurrencyToken),
  );
  assert.equal(again.status, "saved");
});

test("a save against a published template finds no draft", async () => {
  const template = await prisma.contractTemplate.create({
    data: {
      name: `${namePrefix} Published agreement`,
      status: "PUBLISHED",
      versions: {
        create: {
          versionNumber: 1,
          snapshot: { blocks: [], variables: [] },
          publishedAt: new Date(),
        },
      },
    },
  });

  const result = await saveContractTemplateDraftSnapshot(
    template.id,
    snapshotWith("Late edit"),
    template.updatedAt,
  );

  assert.deepEqual(result, { status: "draft-missing" });
});

test("editing a template never changes a generated or signed contract", async () => {
  const published = snapshotWith("Original terms") as unknown as Prisma.InputJsonObject;
  const template = await prisma.contractTemplate.create({
    data: {
      name: `${namePrefix} Global agreement`,
      status: "PUBLISHED",
      versions: {
        create: { versionNumber: 1, snapshot: published, publishedAt: new Date() },
      },
    },
    include: { versions: true },
  });
  const v1 = template.versions[0]!;

  // Two clients sign contracts from the same global v1.
  const contracts = [];
  for (const suffix of ["c", "d"]) {
    const relationship = await prisma.clientRelationship.create({
      data: { name: `Signed ${suffix}`, slug: `${slugPrefix}-${suffix}` },
    });
    contracts.push(
      await prisma.contract.create({
        data: {
          clientRelationshipId: relationship.id,
          contractTemplateVersionId: v1.id,
          status: "COMPLETE",
          signerEmail: `client-${suffix}@example.com`,
        },
      }),
    );
  }

  // A published template refuses direct edits.
  assert.equal(await updateContractTemplateDraft(template.id, { blocks: [] }), null);

  // Start a new draft the way startNewDraftVersionAction does, then edit it.
  await prisma.$transaction([
    prisma.contractTemplateVersion.create({
      data: { contractTemplateId: template.id, versionNumber: 2, snapshot: published },
    }),
    prisma.contractTemplate.update({ where: { id: template.id }, data: { status: "DRAFT" } }),
  ]);
  const draftTemplate = await prisma.contractTemplate.findUniqueOrThrow({
    where: { id: template.id },
  });
  const saved = await saveContractTemplateDraftSnapshot(
    template.id,
    snapshotWith("Rewritten terms"),
    draftTemplate.updatedAt,
  );
  assert.equal(saved.status, "saved");
  assert.ok(
    await updateContractTemplateDraft(template.id, { blocks: [{ type: "text" }] }),
  );
  assert.equal((await publishContractTemplateVersion(template.id)).status, "published");

  const v1After = await prisma.contractTemplateVersion.findUniqueOrThrow({
    where: { id: v1.id },
  });
  assert.deepEqual(v1After.snapshot, published, "a published version is immutable");
  assert.equal(v1After.publishedAt?.getTime(), v1.publishedAt?.getTime());
  assert.equal(v1After.blocks, null);

  const v2 = await prisma.contractTemplateVersion.findUniqueOrThrow({
    where: {
      contractTemplateId_versionNumber: { contractTemplateId: template.id, versionNumber: 2 },
    },
  });
  assert.deepEqual(v2.snapshot, snapshotWith("Rewritten terms"));

  for (const contract of contracts) {
    const stored = await prisma.contract.findUniqueOrThrow({
      where: { id: contract.id },
      include: { templateVersion: true },
    });
    assert.equal(stored.contractTemplateVersionId, v1.id);
    assert.deepEqual(stored.templateVersion?.snapshot, published);
    assert.equal(stored.status, "COMPLETE");
    assert.equal(stored.updatedAt.getTime(), contract.updatedAt.getTime());
  }
});
