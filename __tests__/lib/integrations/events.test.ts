import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * The Signals event log (Unit 17) must never fail the webhook or archival it
 * describes, and an archive failure stays visible only until that contract
 * archives.
 */
const integrationEvent = prismaModel("create", "updateMany", "deleteMany");

mock.module("@/lib/db/client", {
  namedExports: { prisma: { integrationEvent } },
});

type Events = typeof import("@/lib/integrations/events");
let recordIntegrationEvent: Events["recordIntegrationEvent"];
let resolveArchiveFailures: Events["resolveArchiveFailures"];

before(async () => {
  ({ recordIntegrationEvent, resolveArchiveFailures } = await import("@/lib/integrations/events"));
});

beforeEach(() => {
  resetModels(integrationEvent);
});

test("a failed write is swallowed, never thrown", async () => {
  integrationEvent.create.mock.mockImplementation(async () => {
    throw new Error("db down");
  });
  await assert.doesNotReject(
    recordIntegrationEvent({ source: "DOCUSIGN_WEBHOOK", ok: true }),
  );
});

test("old successful events are pruned on a successful write, at most once an hour", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-27T12:00:00.000Z") });

  // A failure row never triggers a prune.
  await recordIntegrationEvent({ source: "STRIPE_WEBHOOK", ok: false });
  assert.equal(integrationEvent.deleteMany.mock.callCount(), 0);

  await recordIntegrationEvent({ source: "DOCUSIGN_WEBHOOK", ok: true });
  await recordIntegrationEvent({ source: "DOCUSIGN_WEBHOOK", ok: true });
  assert.equal(integrationEvent.deleteMany.mock.callCount(), 1);
  // Only successes older than 90 days: failures stay for Signals.
  assert.deepEqual(argsOf(integrationEvent.deleteMany).where, {
    ok: true,
    createdAt: { lt: new Date("2026-08-29T12:00:00.000Z") },
  });

  t.mock.timers.tick(60 * 60 * 1000);
  integrationEvent.deleteMany.mock.mockImplementation(async () => {
    throw new Error("db down");
  });
  await assert.doesNotReject(recordIntegrationEvent({ source: "DOCUSIGN_WEBHOOK", ok: true }));
  assert.equal(integrationEvent.deleteMany.mock.callCount(), 2);
});

test("long details are capped", async () => {
  await recordIntegrationEvent({
    source: "CONTRACT_PDF_ARCHIVE",
    ok: false,
    contractId: "c1",
    detail: "x".repeat(2000),
  });
  const data = argsOf(integrationEvent.create).data as { detail: string; contractId: string };
  assert.equal(data.detail.length, 500);
  assert.equal(data.contractId, "c1");
});

test("resolving touches only that contract's open archive failures", async () => {
  await resolveArchiveFailures("c1");
  assert.deepEqual(argsOf(integrationEvent.updateMany).where, {
    source: "CONTRACT_PDF_ARCHIVE",
    ok: false,
    contractId: "c1",
    resolvedAt: null,
  });
});
