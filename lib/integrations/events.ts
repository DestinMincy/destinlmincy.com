import { prisma } from "@/lib/db/client";
import type { IntegrationEventSource } from "@/lib/generated/prisma/enums";

/**
 * The integration event log behind the admin Today "Signals" panel
 * (Unit 17, owner decision). Writes are best effort: a logging failure must
 * never fail the webhook or the archival it describes.
 */

/** Successful events are only read for "last delivery", so old ones are dropped. */
const OK_EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
let lastPrunedAt = 0;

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
    // Pruned at most once an hour per process, and only after a successful
    // event was written, so the newest one always survives. Failures are kept.
    const now = Date.now();
    if (event.ok && now - lastPrunedAt >= PRUNE_INTERVAL_MS) {
      lastPrunedAt = now;
      await prisma.integrationEvent.deleteMany({
        where: { ok: true, createdAt: { lt: new Date(now - OK_EVENT_RETENTION_MS) } },
      });
    }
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
