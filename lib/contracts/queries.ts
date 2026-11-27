import { templatePublishBlockers } from "@/lib/contracts/publish-checks";
import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
import type { TemplateSnapshot } from "@/lib/contracts/types";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";

// ── Contract Templates ──────────────────────────────────────────────────────

// Templates are global: one template serves every client. Contracts record
// the exact published version they were generated from.

/**
 * A28: every non-archived template with its latest version and the number of
 * distinct clients that have a contract generated from any of its versions.
 */
export async function listContractTemplatesWithUsage() {
  const [templates, pairs] = await Promise.all([
    prisma.contractTemplate.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        status: true,
        updatedAt: true,
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
          select: { versionNumber: true, publishedAt: true },
        },
      },
    }),
    // One row per (version, client), not one per contract.
    prisma.contract.findMany({
      where: { templateVersion: { contractTemplate: { status: { not: "ARCHIVED" } } } },
      distinct: ["contractTemplateVersionId", "clientRelationshipId"],
      select: {
        clientRelationshipId: true,
        templateVersion: { select: { contractTemplateId: true } },
      },
    }),
  ]);

  const clients = new Map<string, Set<string>>();
  for (const pair of pairs) {
    const templateId = pair.templateVersion?.contractTemplateId;
    if (!templateId) continue;
    const set = clients.get(templateId) ?? new Set<string>();
    set.add(pair.clientRelationshipId);
    clients.set(templateId, set);
  }

  return templates.map((template) => ({
    ...template,
    clientCount: clients.get(template.id)?.size ?? 0,
  }));
}

/**
 * A19 picker: templates a contract can be generated from, meaning not
 * archived and with at least one published version. Published versions come
 * newest first; drafts are never offered.
 */
export async function listGeneratableTemplates() {
  return prisma.contractTemplate.findMany({
    where: {
      status: { not: "ARCHIVED" },
      versions: { some: { publishedAt: { not: null } } },
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      versions: {
        where: { publishedAt: { not: null } },
        orderBy: { versionNumber: "desc" },
        select: { id: true, versionNumber: true },
      },
    },
  });
}

/** The stored snapshot of one version, for the generate form's variables. */
export async function getTemplateVersionSnapshot(versionId: string) {
  const version = await prisma.contractTemplateVersion.findUnique({
    where: { id: versionId },
    select: { snapshot: true },
  });
  return version?.snapshot ?? null;
}

/**
 * A16 "Start from": one starting point per template that is not archived,
 * its latest version. That is the newest published version, or the draft
 * when the template has never been published.
 */
export async function listTemplateStartingPoints(): Promise<
  { versionId: string; templateName: string; versionNumber: number }[]
> {
  const templates = await prisma.contractTemplate.findMany({
    where: { status: { not: "ARCHIVED" } },
    orderBy: { name: "asc" },
    select: {
      name: true,
      versions: {
        orderBy: { versionNumber: "desc" },
        select: { id: true, versionNumber: true, publishedAt: true },
      },
    },
  });

  return templates.flatMap((template) => {
    const version =
      template.versions.find((v) => v.publishedAt !== null) ?? template.versions[0];
    return version
      ? [
          {
            versionId: version.id,
            templateName: template.name,
            versionNumber: version.versionNumber,
          },
        ]
      : [];
  });
}

/**
 * A17: a template with every version's status and usage, newest first.
 * Snapshots are left out; the page reads the two it shows with
 * `getTemplateVersionSnapshots`.
 */
export async function getContractTemplate(id: string) {
  return prisma.contractTemplate.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      status: true,
      versions: {
        orderBy: { versionNumber: "desc" },
        select: {
          id: true,
          versionNumber: true,
          publishedAt: true,
          archivedAt: true,
          _count: { select: { generatedContracts: true } },
        },
      },
    },
  });
}

/** Stored snapshots by version id. */
export async function getTemplateVersionSnapshots(
  versionIds: string[],
): Promise<Map<string, unknown>> {
  const versions = await prisma.contractTemplateVersion.findMany({
    where: { id: { in: versionIds } },
    select: { id: true, snapshot: true },
  });
  return new Map(versions.map((version) => [version.id, version.snapshot]));
}

/** How many distinct clients have a contract from any version of a template. */
export async function countTemplateClients(templateId: string): Promise<number> {
  const clients = await prisma.contract.findMany({
    where: { templateVersion: { contractTemplateId: templateId } },
    distinct: ["clientRelationshipId"],
    select: { clientRelationshipId: true },
  });
  return clients.length;
}

export type PublishTemplateResult =
  | { status: "published"; versionId: string; versionNumber: number }
  /**
   * The template is missing or is not a DRAFT. An ARCHIVED template is never
   * republished, and a PUBLISHED one has no draft to publish.
   */
  | { status: "not-draft" }
  /** The template is a DRAFT but holds no unpublished version. */
  | { status: "no-draft-version" }
  /** The draft cannot be published yet (A18 "Can’t publish yet"). */
  | { status: "blocked"; reasons: string[] };

/**
 * Publishes the current draft version: sets publishedAt and marks the
 * template PUBLISHED. The only way a version is published.
 *
 * The template is claimed first: a conditional update moves it from DRAFT to
 * PUBLISHED, so an archived template cannot be republished and a draft save
 * (which needs a DRAFT template) either lands before the claim or is refused
 * after it. The draft is read and checked (`templatePublishBlockers`) only
 * after the claim, so what is published is exactly what was checked. A
 * refusal after the claim throws, which rolls the claim back.
 */
export async function publishContractTemplateVersion(
  templateId: string,
): Promise<PublishTemplateResult> {
  return prisma
    .$transaction(async (tx): Promise<PublishTemplateResult> => {
      const claimed = await tx.contractTemplate.updateMany({
        where: { id: templateId, status: "DRAFT" },
        data: { status: "PUBLISHED" },
      });
      if (claimed.count === 0) {
        return { status: "not-draft" };
      }

      const draftVersion = await tx.contractTemplateVersion.findFirst({
        where: { contractTemplateId: templateId, publishedAt: null },
        orderBy: { createdAt: "desc" },
        select: { id: true, versionNumber: true, snapshot: true },
      });
      if (!draftVersion) {
        throw new PublishRefusedError({ status: "no-draft-version" });
      }

      const parsed = parseTemplateSnapshot(draftVersion.snapshot);
      if (!parsed.ok) {
        throw new PublishRefusedError({ status: "blocked", reasons: [parsed.error] });
      }
      const reasons = templatePublishBlockers(parsed.snapshot);
      if (reasons.length > 0) {
        throw new PublishRefusedError({ status: "blocked", reasons });
      }

      // Conditional, so a version is stamped once and never re-stamped.
      const stamped = await tx.contractTemplateVersion.updateMany({
        where: { id: draftVersion.id, publishedAt: null },
        data: { publishedAt: new Date() },
      });
      if (stamped.count === 0) {
        throw new PublishRefusedError({ status: "no-draft-version" });
      }

      return {
        status: "published",
        versionId: draftVersion.id,
        versionNumber: draftVersion.versionNumber,
      };
    })
    .catch((error: unknown): PublishTemplateResult => {
      if (error instanceof PublishRefusedError) return error.result;
      throw error;
    });
}

/** Rolls the DRAFT to PUBLISHED claim back when the draft cannot be published. */
class PublishRefusedError extends Error {
  constructor(readonly result: PublishTemplateResult) {
    super(result.status);
  }
}

export type SaveDraftSnapshotResult =
  | { status: "saved"; concurrencyToken: string }
  | { status: "stale" }
  | { status: "draft-missing" };

/**
 * Saves the editor snapshot onto the template's unpublished version, but only
 * if the template has not changed since the editor loaded it.
 * `ContractTemplate.updatedAt` is the concurrency token: the conditional
 * update both checks it and advances it, in the same transaction as the
 * snapshot write, so a stale save never overwrites the draft.
 */
export async function saveContractTemplateDraftSnapshot(
  templateId: string,
  snapshot: TemplateSnapshot,
  expectedUpdatedAt: Date,
): Promise<SaveDraftSnapshotResult> {
  const savedAt = new Date();
  return prisma.$transaction(async (tx): Promise<SaveDraftSnapshotResult> => {
    const claimed = await tx.contractTemplate.updateMany({
      where: {
        id: templateId,
        status: "DRAFT",
        updatedAt: expectedUpdatedAt,
      },
      data: { updatedAt: savedAt },
    });
    if (claimed.count === 0) {
      const exists = await tx.contractTemplate.findFirst({
        where: { id: templateId, status: "DRAFT" },
        select: { id: true },
      });
      return exists ? { status: "stale" } : { status: "draft-missing" };
    }

    const updated = await tx.contractTemplateVersion.updateMany({
      where: { contractTemplateId: templateId, publishedAt: null },
      data: { snapshot: snapshot as unknown as Prisma.InputJsonValue },
    });
    if (updated.count === 0) {
      throw new DraftVersionMissingError();
    }

    return { status: "saved", concurrencyToken: savedAt.toISOString() };
  }).catch((error: unknown): SaveDraftSnapshotResult => {
    if (error instanceof DraftVersionMissingError) {
      return { status: "draft-missing" };
    }
    throw error;
  });
}

/** Rolls the token bump back when the template has no unpublished version. */
class DraftVersionMissingError extends Error {}

export async function getContractTemplateDraftSnapshot(templateId: string) {
  const found = await prisma.contractTemplate.findFirst({
    where: { id: templateId, status: "DRAFT" },
    select: {
      id: true,
      name: true,
      updatedAt: true,
      versions: {
        where: { publishedAt: null },
        orderBy: { versionNumber: "desc" },
        take: 1,
        select: { id: true, versionNumber: true, snapshot: true },
      },
    },
  });
  if (!found) return null;

  const { versions, ...template } = found;
  return { template, draftVersion: versions[0] ?? null };
}

// ── Contracts ───────────────────────────────────────────────────────────────

/** A relationship's contracts with the template and version each came from. */
export async function listContracts(relationshipId: string) {
  return prisma.contract.findMany({
    where: { clientRelationshipId: relationshipId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      signerEmail: true,
      s3Key: true,
      signedS3Key: true,
      docusignEnvelopeId: true,
      lastReminderAt: true,
      reminderCount: true,
      updatedAt: true,
      templateVersion: {
        select: {
          versionNumber: true,
          contractTemplate: { select: { name: true } },
        },
      },
    },
  });
}
