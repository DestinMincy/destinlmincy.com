import type { TemplateSnapshot } from "@/lib/contracts/types";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { ContractStatus } from "@/lib/generated/prisma/enums";

// ── Contract Templates ──────────────────────────────────────────────────────

// Templates are global: one template serves every client. Contracts record
// the exact published version they were generated from.

export async function listContractTemplates() {
  return prisma.contractTemplate.findMany({
    where: { status: { not: "ARCHIVED" } },
    orderBy: { updatedAt: "desc" },
    include: {
      _count: { select: { versions: true } },
      versions: {
        orderBy: { versionNumber: "desc" },
        take: 1,
        select: {
          id: true,
          versionNumber: true,
          publishedAt: true,
          createdAt: true,
        },
      },
    },
  });
}

/**
 * A28: every non-archived template with its latest version and the number of
 * distinct clients that have a contract generated from any of its versions.
 */
export async function listContractTemplatesWithUsage() {
  const templates = await listContractTemplates();
  const ids = templates.map((t) => t.id);
  const contracts =
    ids.length > 0
      ? await prisma.contract.findMany({
          where: { templateVersion: { contractTemplateId: { in: ids } } },
          select: {
            clientRelationshipId: true,
            templateVersion: { select: { contractTemplateId: true } },
          },
        })
      : [];

  const clients = new Map<string, Set<string>>();
  for (const contract of contracts) {
    const templateId = contract.templateVersion?.contractTemplateId;
    if (!templateId) continue;
    const set = clients.get(templateId) ?? new Set<string>();
    set.add(contract.clientRelationshipId);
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
        select: { id: true, versionNumber: true, snapshot: true },
      },
    },
  });
}

export async function getContractTemplate(id: string) {
  return prisma.contractTemplate.findUnique({
    where: { id },
    include: {
      versions: { orderBy: { versionNumber: "desc" } },
    },
  });
}

export async function getContractTemplateVersion(id: string) {
  return prisma.contractTemplateVersion.findUnique({ where: { id } });
}

export async function createContractTemplate(data: { name: string }) {
  return prisma.contractTemplate.create({
    data: {
      name: data.name,
      status: "DRAFT",
    },
    select: { id: true },
  });
}

/**
 * Updates the draft blocks/variables on the most recent unpublished version
 * of the template. Creates a version record if none exists yet.
 * Only operates when the template status is DRAFT.
 */
export async function updateContractTemplateDraft(
  templateId: string,
  data: { blocks?: unknown; variables?: unknown },
) {
  return prisma.$transaction(async (tx) => {
    const template = await tx.contractTemplate.findFirst({
      where: { id: templateId },
      select: { id: true, status: true },
    });

    if (!template || template.status !== "DRAFT") {
      return null;
    }

    const draftVersion = await tx.contractTemplateVersion.findFirst({
      where: { contractTemplateId: templateId, publishedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    if (draftVersion) {
      return tx.contractTemplateVersion.update({
        where: { id: draftVersion.id },
        data: {
          blocks: data.blocks !== undefined ? (data.blocks as object) : undefined,
          variables: data.variables !== undefined ? (data.variables as object) : undefined,
        },
        select: { id: true },
      });
    }

    const maxVersion = await tx.contractTemplateVersion.findFirst({
      where: { contractTemplateId: templateId },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });

    return tx.contractTemplateVersion.create({
      data: {
        contractTemplateId: templateId,
        versionNumber: (maxVersion?.versionNumber ?? 0) + 1,
        blocks: data.blocks !== undefined ? (data.blocks as object) : undefined,
        variables: data.variables !== undefined ? (data.variables as object) : undefined,
      },
      select: { id: true },
    });
  });
}

/**
 * Publishes the current draft version: sets publishedAt and marks the
 * template PUBLISHED. Operates only when template status is DRAFT.
 */
export async function publishContractTemplateVersion(templateId: string) {
  return prisma.$transaction(async (tx) => {
    const template = await tx.contractTemplate.findFirst({
      where: { id: templateId },
      select: { id: true, status: true },
    });

    if (!template || template.status !== "DRAFT") {
      return null;
    }

    const draftVersion = await tx.contractTemplateVersion.findFirst({
      where: { contractTemplateId: templateId, publishedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    if (!draftVersion) {
      return null;
    }

    const published = await tx.contractTemplateVersion.update({
      where: { id: draftVersion.id },
      data: { publishedAt: new Date() },
      select: { id: true },
    });

    await tx.contractTemplate.update({
      where: { id: templateId },
      data: { status: "PUBLISHED" },
      select: { id: true },
    });

    return published;
  });
}

export async function archiveContractTemplate(id: string) {
  return prisma.contractTemplate.updateMany({
    where: { id },
    data: { status: "ARCHIVED" },
  });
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
  const template = await prisma.contractTemplate.findFirst({
    where: { id: templateId, status: "DRAFT" },
    select: { id: true, name: true, updatedAt: true },
  });

  if (!template) return null;

  const draftVersion = await prisma.contractTemplateVersion.findFirst({
    where: { contractTemplateId: templateId, publishedAt: null },
    orderBy: { versionNumber: "desc" },
    select: { id: true, versionNumber: true, snapshot: true },
  });

  return { template, draftVersion };
}

// ── Contracts ───────────────────────────────────────────────────────────────

export interface CreateContractInput {
  clientRelationshipId: string;
  projectId?: string | null;
  contractTemplateVersionId: string;
  fieldValues?: unknown;
  signerEmail?: string | null;
  signerClerkUserId?: string | null;
}

export async function createContract(data: CreateContractInput) {
  return prisma.contract.create({
    data: {
      clientRelationshipId: data.clientRelationshipId,
      projectId: data.projectId ?? null,
      contractTemplateVersionId: data.contractTemplateVersionId,
      fieldValues: data.fieldValues !== undefined ? (data.fieldValues as object) : undefined,
      status: "DRAFT",
      signerEmail: data.signerEmail ?? null,
      signerClerkUserId: data.signerClerkUserId ?? null,
    },
    select: { id: true },
  });
}

export async function listContracts(relationshipId: string) {
  return prisma.contract.findMany({
    where: { clientRelationshipId: relationshipId },
    orderBy: { updatedAt: "desc" },
    include: {
      templateVersion: { select: { id: true, versionNumber: true, publishedAt: true } },
    },
  });
}

export async function getContract(id: string, relationshipId: string) {
  return prisma.contract.findFirst({
    where: { id, clientRelationshipId: relationshipId },
    include: {
      templateVersion: true,
    },
  });
}

export interface UpdateContractStatusExtra {
  docusignEnvelopeId?: string | null;
  docusignStatus?: string | null;
  s3Key?: string | null;
  s3Bucket?: string | null;
}

export async function updateContractStatus(
  id: string,
  relationshipId: string,
  status: ContractStatus,
  extra?: UpdateContractStatusExtra,
) {
  return prisma.contract.updateMany({
    where: { id, clientRelationshipId: relationshipId },
    data: {
      status,
      ...(extra?.docusignEnvelopeId !== undefined
        ? ({
            docusignEnvelopeId: extra.docusignEnvelopeId,
          } satisfies Prisma.ContractUncheckedUpdateManyInput)
        : {}),
      ...(extra?.docusignStatus !== undefined
        ? ({
            docusignStatus: extra.docusignStatus,
          } satisfies Prisma.ContractUncheckedUpdateManyInput)
        : {}),
      ...(extra?.s3Key !== undefined
        ? ({ s3Key: extra.s3Key } satisfies Prisma.ContractUncheckedUpdateManyInput)
        : {}),
      ...(extra?.s3Bucket !== undefined
        ? ({
            s3Bucket: extra.s3Bucket,
          } satisfies Prisma.ContractUncheckedUpdateManyInput)
        : {}),
    },
  });
}

export type ContractTemplateListItem = Awaited<
  ReturnType<typeof listContractTemplates>
>[number];

export type ContractTemplateDetail = NonNullable<
  Awaited<ReturnType<typeof getContractTemplate>>
>;

export type ContractListItem = Awaited<
  ReturnType<typeof listContracts>
>[number];

export type ContractDetail = NonNullable<
  Awaited<ReturnType<typeof getContract>>
>;
