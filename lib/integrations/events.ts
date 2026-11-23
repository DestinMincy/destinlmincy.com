import { prisma } from "@/lib/db/client";
import type { IntegrationEventSource } from "@/lib/generated/prisma/enums";

/**
 * The integration event log behind the admin Today "Signals" panel
 * (Unit 17, owner decision). Writes are best effort: a logging failure must
 * never fail the webhook or the archival it describes.
 */

export async function recordIntegrationEvent(event: {
  source: IntegrationEventSource;
  ok: boolean;
  detail?: string;
  contractId?: string;
}): Promise<void> {
  try {
    await prisma.integrationEvent.create({
      data: {
        source: event.source,
        ok: event.ok,
        detail: event.detail?.slice(0, 500) ?? null,
        contractId: event.contractId ?? null,
      },
    });
  } catch (error: unknown) {
    console.error(
      "Failed to record integration event",
      error instanceof Error ? error.message : String(error),
    );
  }
}

/** Marks a contract's open archive failures resolved once its PDF is stored. */
export async function resolveArchiveFailures(contractId: string): Promise<void> {
  try {
    await prisma.integrationEvent.updateMany({
      where: { source: "CONTRACT_PDF_ARCHIVE", ok: false, contractId, resolvedAt: null },
      data: { resolvedAt: new Date() },
    });
  } catch (error: unknown) {
    console.error(
      "Failed to resolve archive failures",
      error instanceof Error ? error.message : String(error),
    );
  }
}

export interface SignalsSnapshot {
  /** Last verified DocuSign webhook delivery, or null if none recorded. */
  lastDocuSignEventAt: Date | null;
  /** Contracts whose signed PDF failed to archive and has not since. */
  unresolvedArchiveFailures: { contractId: string; clientRelationshipId: string }[];
}

export async function getSignalsSnapshot(): Promise<SignalsSnapshot> {
  const [last, failures] = await Promise.all([
    prisma.integrationEvent.findFirst({
      where: { source: "DOCUSIGN_WEBHOOK", ok: true },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.integrationEvent.findMany({
      where: { source: "CONTRACT_PDF_ARCHIVE", ok: false, resolvedAt: null },
      distinct: ["contractId"],
      select: { contractId: true },
    }),
  ]);
  const ids = failures.map((f) => f.contractId).filter((id): id is string => Boolean(id));
  const contracts = ids.length
    ? await prisma.contract.findMany({
        where: { id: { in: ids }, status: { not: "COMPLETE" } },
        select: { id: true, clientRelationshipId: true },
      })
    : [];
  return {
    lastDocuSignEventAt: last?.createdAt ?? null,
    unresolvedArchiveFailures: contracts.map((c) => ({
      contractId: c.id,
      clientRelationshipId: c.clientRelationshipId,
    })),
  };
}
