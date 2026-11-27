import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * `tx` stands in for the Prisma transaction client.
 * `publishContractTemplateVersion` runs entirely inside `prisma.$transaction`,
 * so the guards under test live on these handles rather than on the
 * top-level client.
 */
const tx = {
  contractTemplate: prismaModel("updateMany"),
  contractTemplateVersion: prismaModel("findFirst", "updateMany"),
};

const $transaction = mock.fn<
  (run: (client: typeof tx) => Promise<unknown>) => Promise<unknown>
>(async (run) => run(tx));

mock.module("@/lib/db/client", {
  namedExports: {
    prisma: { $transaction },
  },
});

type Queries = typeof import("@/lib/contracts/queries");

let publishContractTemplateVersion: Queries["publishContractTemplateVersion"];

before(async () => {
  ({ publishContractTemplateVersion } = await import("@/lib/contracts/queries"));
});

beforeEach(() => {
  resetModels(tx.contractTemplate, tx.contractTemplateVersion);

  $transaction.mock.resetCalls();
  $transaction.mock.mockImplementation(async (run) => run(tx));
});

/** A draft with nothing that blocks publishing. */
const PUBLISHABLE = {
  blocks: [{ id: "b1", type: "paragraph", content: "Terms for {{client}}", order: 0 }],
  variables: [{ key: "client", label: "Client", required: true }],
};

/** The publish claim succeeds: one DRAFT row moved to PUBLISHED. */
function draftTemplate() {
  tx.contractTemplate.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
}

/** A draft version the publish reads after its claim, and can stamp. */
function draftVersion(snapshot: unknown = PUBLISHABLE) {
  tx.contractTemplateVersion.findFirst.mock.mockImplementation(async () => ({
    id: "ver-1",
    versionNumber: 3,
    snapshot,
  }));
  tx.contractTemplateVersion.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
}

/** The publish claim found no DRAFT template (published, archived or missing). */
function claimRefused() {
  tx.contractTemplate.updateMany.mock.mockImplementation(async () => ({ count: 0 }));
}

// ── Publishing ───────────────────────────────────────────────────────────────

test("publishContractTemplateVersion stamps publishedAt and marks the template PUBLISHED", async () => {
  draftTemplate();
  draftVersion();

  const before = Date.now();
  const result = await publishContractTemplateVersion("tpl-1");
  const after = Date.now();

  assert.deepEqual(result, {
    status: "published",
    versionId: "ver-1",
    versionNumber: 3,
  });

  const versionArgs = argsOf(tx.contractTemplateVersion.updateMany);
  // Conditional on still being unpublished: a version is never re-stamped.
  assert.deepEqual(versionArgs.where, { id: "ver-1", publishedAt: null });

  const publishedAt = versionArgs.data.publishedAt as Date;
  assert.ok(publishedAt instanceof Date);
  assert.ok(publishedAt.getTime() >= before && publishedAt.getTime() <= after);

  const templateArgs = argsOf(tx.contractTemplate.updateMany);
  // Templates are global: the claim is by id and status, no relationship scope.
  assert.deepEqual(templateArgs.where, { id: "tpl-1", status: "DRAFT" });
  assert.equal(templateArgs.data.status, "PUBLISHED");
});

test("publishContractTemplateVersion claims the template before it reads the draft", async () => {
  // The race this guards: a draft save landing between the content check and
  // the publish. Once the template is claimed, a save (DRAFT only) is refused.
  const order: string[] = [];
  draftTemplate();
  draftVersion();
  tx.contractTemplate.updateMany.mock.mockImplementation(async () => {
    order.push("claim");
    return { count: 1 };
  });
  tx.contractTemplateVersion.findFirst.mock.mockImplementation(async () => {
    order.push("read");
    return { id: "ver-1", versionNumber: 3, snapshot: PUBLISHABLE };
  });

  await publishContractTemplateVersion("tpl-1");

  assert.deepEqual(order, ["claim", "read"]);
  assert.equal(
    $transaction.mock.callCount(),
    1,
    "publishing must be atomic across the version and the template",
  );
});

test("publishContractTemplateVersion selects the unpublished draft version", async () => {
  draftTemplate();
  draftVersion();

  await publishContractTemplateVersion("tpl-1");

  assert.deepEqual(argsOf(tx.contractTemplateVersion.findFirst).where, {
    contractTemplateId: "tpl-1",
    publishedAt: null,
  });
});

test("publishContractTemplateVersion refuses a template that is not a draft", async () => {
  // Published, archived and missing templates all fail the claim. The bug
  // this guards: an archived template still holding an unpublished version
  // used to be republished, because nothing read its status.
  claimRefused();
  draftVersion();

  const result = await publishContractTemplateVersion("tpl-1");

  assert.deepEqual(result, { status: "not-draft" });
  assert.equal(tx.contractTemplateVersion.findFirst.mock.callCount(), 0);
  assert.equal(tx.contractTemplateVersion.updateMany.mock.callCount(), 0);
});

/** Runs a publish whose transaction must end by throwing (a rollback). */
async function publishRolledBack() {
  let threw = false;
  $transaction.mock.mockImplementation(async (run) => {
    try {
      return await run(tx);
    } catch (error) {
      threw = true;
      throw error;
    }
  });
  const result = await publishContractTemplateVersion("tpl-1");
  assert.ok(threw, "a refusal after the claim must roll the claim back");
  return result;
}

test("publishContractTemplateVersion refuses a draft with an unused variable and rolls back", async () => {
  draftTemplate();
  draftVersion({
    ...PUBLISHABLE,
    variables: [
      ...PUBLISHABLE.variables,
      { key: "startDate", label: "Start date", required: false },
    ],
  });

  const result = await publishRolledBack();

  assert.deepEqual(result, {
    status: "blocked",
    reasons: ["“startDate” is defined but never used. Use it or remove it."],
  });
  assert.equal(tx.contractTemplateVersion.updateMany.mock.callCount(), 0);
});

test("publishContractTemplateVersion reports a draft template with no draft version and rolls back", async () => {
  draftTemplate();
  tx.contractTemplateVersion.findFirst.mock.mockImplementation(async () => null);

  const result = await publishRolledBack();

  assert.deepEqual(result, { status: "no-draft-version" });
  assert.equal(tx.contractTemplateVersion.updateMany.mock.callCount(), 0);
});

test("publishContractTemplateVersion rolls back when the version was published meanwhile", async () => {
  draftTemplate();
  draftVersion();
  tx.contractTemplateVersion.updateMany.mock.mockImplementation(async () => ({ count: 0 }));

  assert.deepEqual(await publishRolledBack(), { status: "no-draft-version" });
});

test("publishContractTemplateVersion lets an unexpected failure through", async () => {
  draftTemplate();
  tx.contractTemplateVersion.findFirst.mock.mockImplementation(async () => {
    throw new Error("connection reset");
  });

  await assert.rejects(() => publishContractTemplateVersion("tpl-1"), /connection reset/);
});
