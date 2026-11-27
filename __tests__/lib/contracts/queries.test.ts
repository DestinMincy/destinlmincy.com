import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * `tx` stands in for the Prisma transaction client. Both
 * `updateContractTemplateDraft` and `publishContractTemplateVersion` run
 * entirely inside `prisma.$transaction`, so the immutability guards under test
 * live on these handles rather than on the top-level client.
 */
const tx = {
  contractTemplate: prismaModel("findFirst", "update", "updateMany"),
  contractTemplateVersion: prismaModel("findFirst", "update", "create", "updateMany"),
};

const contract = prismaModel("create", "findMany", "findFirst", "updateMany");
const contractTemplate = prismaModel(
  "findMany",
  "findFirst",
  "create",
  "updateMany",
);
const contractTemplateVersion = prismaModel("findUnique", "findFirst");

const $transaction = mock.fn<
  (run: (client: typeof tx) => Promise<unknown>) => Promise<unknown>
>(async (run) => run(tx));

mock.module("@/lib/db/client", {
  namedExports: {
    prisma: {
      $transaction,
      contract,
      contractTemplate,
      contractTemplateVersion,
    },
  },
});

type Queries = typeof import("@/lib/contracts/queries");

let publishContractTemplateVersion: Queries["publishContractTemplateVersion"];
let updateContractTemplateDraft: Queries["updateContractTemplateDraft"];
let createContract: Queries["createContract"];
let archiveContractTemplate: Queries["archiveContractTemplate"];

before(async () => {
  ({
    publishContractTemplateVersion,
    updateContractTemplateDraft,
    createContract,
    archiveContractTemplate,
  } = await import("@/lib/contracts/queries"));
});

beforeEach(() => {
  resetModels(
    tx.contractTemplate,
    tx.contractTemplateVersion,
    contract,
    contractTemplate,
    contractTemplateVersion,
  );

  $transaction.mock.resetCalls();
  $transaction.mock.mockImplementation(async (run) => run(tx));
});

/** A draft with nothing that blocks publishing. */
const PUBLISHABLE = {
  blocks: [{ id: "b1", type: "paragraph", content: "Terms for {{client}}", order: 0 }],
  variables: [{ key: "client", label: "Client", required: true }],
};

/** Puts the template into the DRAFT state the write paths require. */
function draftTemplate() {
  tx.contractTemplate.findFirst.mock.mockImplementation(async () => ({
    id: "tpl-1",
    status: "DRAFT",
  }));
  // The publish claim: one DRAFT row moved to PUBLISHED.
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

// ── Draft immutability ───────────────────────────────────────────────────────

test("updateContractTemplateDraft rejects published templates", async () => {
  tx.contractTemplate.findFirst.mock.mockImplementation(async () => ({
    id: "tpl-1",
    status: "PUBLISHED",
  }));

  const result = await updateContractTemplateDraft("tpl-1", {
    blocks: [{ type: "text", value: "tampered" }],
  });

  assert.equal(result, null);
  assert.equal(tx.contractTemplateVersion.update.mock.callCount(), 0);
  assert.equal(tx.contractTemplateVersion.create.mock.callCount(), 0);
});

test("updateContractTemplateDraft rejects archived templates", async () => {
  tx.contractTemplate.findFirst.mock.mockImplementation(async () => ({
    id: "tpl-1",
    status: "ARCHIVED",
  }));

  const result = await updateContractTemplateDraft("tpl-1", {
    blocks: [],
  });

  assert.equal(result, null);
  assert.equal(tx.contractTemplateVersion.update.mock.callCount(), 0);
});

test("updateContractTemplateDraft rejects a template that does not exist", async () => {
  tx.contractTemplate.findFirst.mock.mockImplementation(async () => null);

  const result = await updateContractTemplateDraft("tpl-missing", {
    blocks: [],
  });

  assert.equal(result, null);
  assert.equal(tx.contractTemplateVersion.update.mock.callCount(), 0);
  assert.deepEqual(argsOf(tx.contractTemplate.findFirst).where, { id: "tpl-missing" });
});

test("updateContractTemplateDraft writes to the existing draft version", async () => {
  const blocks = [{ type: "text", value: "Scope of work" }];

  draftTemplate();
  tx.contractTemplateVersion.findFirst.mock.mockImplementation(async () => ({
    id: "ver-draft",
  }));
  tx.contractTemplateVersion.update.mock.mockImplementation(async () => ({
    id: "ver-draft",
  }));

  const result = await updateContractTemplateDraft("tpl-1", { blocks });

  assert.deepEqual(result, { id: "ver-draft" });

  const args = argsOf(tx.contractTemplateVersion.update);
  assert.deepEqual(args.where, { id: "ver-draft" });
  assert.deepEqual(args.data.blocks, blocks);
});

test("updateContractTemplateDraft creates the first version when none exists", async () => {
  draftTemplate();
  // No unpublished draft, and no prior version to take a max versionNumber from.
  tx.contractTemplateVersion.findFirst.mock.mockImplementation(async () => null);
  tx.contractTemplateVersion.create.mock.mockImplementation(async () => ({
    id: "ver-1",
  }));

  const result = await updateContractTemplateDraft("tpl-1", {
    blocks: [],
  });

  assert.deepEqual(result, { id: "ver-1" });

  const { data } = argsOf(tx.contractTemplateVersion.create);
  assert.equal(data.contractTemplateId, "tpl-1");
  assert.equal(data.versionNumber, 1);
});

// ── Contracts ────────────────────────────────────────────────────────────────

test("createContract links to the exact template version", async () => {
  contract.create.mock.mockImplementation(async () => ({ id: "contract-1" }));

  const fieldValues = { clientName: "Acme", fee: "5000" };

  const created = await createContract({
    clientRelationshipId: "rel-1",
    projectId: "proj-1",
    contractTemplateVersionId: "ver-published",
    fieldValues,
    signerEmail: "dana@example.com",
    signerClerkUserId: "user_abc",
  });

  assert.deepEqual(created, { id: "contract-1" });

  const { data } = argsOf(contract.create);
  assert.equal(data.contractTemplateVersionId, "ver-published");
  assert.equal(data.clientRelationshipId, "rel-1");
  assert.equal(data.projectId, "proj-1");
  assert.deepEqual(data.fieldValues, fieldValues);
  assert.equal(data.signerEmail, "dana@example.com");
  assert.equal(data.signerClerkUserId, "user_abc");
});

test("createContract starts in DRAFT status", async () => {
  contract.create.mock.mockImplementation(async () => ({ id: "contract-1" }));

  await createContract({
    clientRelationshipId: "rel-1",
    contractTemplateVersionId: "ver-published",
  });

  const { data } = argsOf(contract.create);
  assert.equal(data.status, "DRAFT");
  assert.equal(data.projectId, null);
  assert.equal(data.signerEmail, null);
});

test("archiveContractTemplate targets the global template by id", async () => {
  contractTemplate.updateMany.mock.mockImplementation(async () => ({
    count: 1,
  }));

  await archiveContractTemplate("tpl-1");

  const args = argsOf(contractTemplate.updateMany);
  assert.deepEqual(args.where, { id: "tpl-1" });
  assert.equal(args.data.status, "ARCHIVED");
});
