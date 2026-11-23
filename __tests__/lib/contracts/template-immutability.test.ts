import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";
import {
  argsOf,
  prismaModel,
  resetModels,
  type PrismaOpMock,
} from "@/__tests__/helpers/prisma-mock";

/**
 * Spec rule (Unit 17, data change 1): "editing a template never changes a
 * generated or signed contract". Templates are global, so one template's
 * edits would reach every client if a published version could change.
 *
 * The real draft, save and publish code runs against a small in-memory store
 * behind the Prisma mocks: published v1 has a signed contract, a new draft is
 * started, edited and published, and v1 plus the contract must come out
 * byte-for-byte the same.
 */
type Row = Record<string, unknown>;

const store: {
  contractTemplate: Row[];
  contractTemplateVersion: Row[];
  contract: Row[];
} = { contractTemplate: [], contractTemplateVersion: [], contract: [] };

/** Every row id a write touched, per model. */
const writes: { model: string; id: unknown }[] = [];

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, expected]) => {
    const actual = row[key];
    if (expected === null) return actual === null || actual === undefined;
    if (expected instanceof Date) {
      return actual instanceof Date && actual.getTime() === expected.getTime();
    }
    if (typeof expected === "object" && expected !== null) {
      if ("not" in expected) {
        const not = (expected as { not: unknown }).not;
        return not === null ? actual !== null && actual !== undefined : actual !== not;
      }
      if ("in" in expected) return (expected as { in: unknown[] }).in.includes(actual);
      // A relation filter, e.g. `contractTemplate: { status: ... }`.
      if (key === "contractTemplate") {
        const parent = store.contractTemplate.find((t) => t.id === row.contractTemplateId);
        return parent != null && matches(parent, expected as Record<string, unknown>);
      }
      throw new Error(`Unsupported filter on ${key}`);
    }
    return actual === expected;
  });
}

function sorted(rows: Row[], orderBy?: Record<string, "asc" | "desc">): Row[] {
  const [field, direction] = Object.entries(orderBy ?? {})[0] ?? [];
  if (!field) return rows;
  return [...rows].sort((a, b) => {
    const left = a[field] as number | Date;
    const right = b[field] as number | Date;
    const diff = Number(left) - Number(right);
    return direction === "desc" ? -diff : diff;
  });
}

type Args = { where?: Record<string, unknown>; data?: Row; orderBy?: Record<string, "asc" | "desc"> };

/** Gives a mocked model in-memory findFirst/findUnique/create/update/updateMany. */
function backModel(name: keyof typeof store, model: Record<string, PrismaOpMock>) {
  const rows = () => store[name];
  const find = async (raw?: unknown) => {
    const args = (raw ?? {}) as Args;
    const row = sorted(rows().filter((r) => matches(r, args.where)), args.orderBy)[0];
    return row ? structuredClone(row) : null;
  };
  model.findFirst?.mock.mockImplementation(find);
  model.findUnique?.mock.mockImplementation(find);
  model.create?.mock.mockImplementation(async (raw?: unknown) => {
    const { data = {} } = raw as Args;
    const row: Row = {
      id: `${name}-${rows().length + 1}`,
      publishedAt: null,
      snapshot: null,
      blocks: null,
      variables: null,
      createdAt: new Date(),
      ...structuredClone(data),
    };
    rows().push(row);
    writes.push({ model: name, id: row.id });
    return structuredClone(row);
  });
  model.update?.mock.mockImplementation(async (raw?: unknown) => {
    const { where, data = {} } = raw as Args;
    const row = rows().find((r) => matches(r, where));
    if (!row) throw new Error(`No ${name} to update`);
    Object.assign(row, structuredClone(data));
    writes.push({ model: name, id: row.id });
    return structuredClone(row);
  });
  model.updateMany?.mock.mockImplementation(async (raw?: unknown) => {
    const { where, data = {} } = raw as Args;
    const hit = rows().filter((r) => matches(r, where));
    for (const row of hit) {
      Object.assign(row, structuredClone(data));
      writes.push({ model: name, id: row.id });
    }
    return { count: hit.length };
  });
}

const contractTemplate = prismaModel("findFirst", "findUnique", "update", "updateMany");
const contractTemplateVersion = prismaModel(
  "findFirst",
  "findUnique",
  "create",
  "update",
  "updateMany",
);
const contract = prismaModel("findFirst", "update", "updateMany");
const client = { contractTemplate, contractTemplateVersion, contract };

const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>(async () => ({
  id: "admin-1",
}));

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath: () => undefined });
mockPackage("next/navigation", {
  redirect: () => {
    throw new Error("REDIRECT");
  },
});
mock.module("@/lib/db/client", {
  namedExports: {
    prisma: {
      ...client,
      $transaction: async (run: (tx: typeof client) => Promise<unknown>) => run(client),
    },
  },
});
mock.module("@/lib/pdf/generate", { namedExports: { generateContractPdf: async () => Buffer.from("") } });
mock.module("@/lib/storage/s3", {
  namedExports: {
    uploadToPrivateS3: async () => ({ bucket: "b", key: "k" }),
    downloadFromPrivateS3: async () => Buffer.from(""),
    deleteFromPrivateS3: async () => undefined,
  },
});
mock.module("@/lib/docusign/client", { namedExports: { sendEnvelopeForSigning: async () => ({}) } });

type Actions = typeof import("@/lib/contracts/actions");
type Queries = typeof import("@/lib/contracts/queries");

let startNewDraftVersionAction: Actions["startNewDraftVersionAction"];
let saveContractTemplateDraftAction: Actions["saveContractTemplateDraftAction"];
let publishContractTemplateVersionFormAction: Actions["publishContractTemplateVersionFormAction"];
let updateContractTemplateDraft: Queries["updateContractTemplateDraft"];

const PUBLISHED_AT = new Date("2026-09-20T10:00:00.000Z");
const ORIGINAL = {
  blocks: [{ id: "b1", type: "paragraph", content: "Original terms for {{clientLegalName}}", order: 0 }],
  variables: [{ key: "clientLegalName", label: "Client legal name", required: true }],
};
const REWRITTEN = {
  blocks: [{ id: "b1", type: "clause", content: "Rewritten terms, deposit {{depositAmount}}", order: 0 }],
  variables: [{ key: "depositAmount", label: "Deposit amount", required: true }],
};

before(async () => {
  ({
    startNewDraftVersionAction,
    saveContractTemplateDraftAction,
    publishContractTemplateVersionFormAction,
  } = await import("@/lib/contracts/actions"));
  ({ updateContractTemplateDraft } = await import("@/lib/contracts/queries"));
});

beforeEach(() => {
  resetModels(contractTemplate, contractTemplateVersion, contract);
  backModel("contractTemplate", contractTemplate);
  backModel("contractTemplateVersion", contractTemplateVersion);
  backModel("contract", contract);
  writes.length = 0;

  store.contractTemplate = [
    {
      id: "tpl-1",
      name: "Web app build",
      status: "PUBLISHED",
      updatedAt: new Date("2026-09-20T10:00:00.000Z"),
    },
  ];
  store.contractTemplateVersion = [
    {
      id: "ver-1",
      contractTemplateId: "tpl-1",
      versionNumber: 1,
      snapshot: structuredClone(ORIGINAL),
      blocks: null,
      variables: null,
      publishedAt: PUBLISHED_AT,
      archivedAt: null,
      createdAt: PUBLISHED_AT,
    },
  ];
  // Two clients signed from the same global v1.
  store.contract = [
    { id: "contract-a", clientRelationshipId: "rel-a", contractTemplateVersionId: "ver-1", status: "COMPLETE" },
    { id: "contract-b", clientRelationshipId: "rel-b", contractTemplateVersionId: "ver-1", status: "SENT_FOR_SIGNING" },
  ];
});

function saveForm(snapshot: unknown, token: Date): FormData {
  const data = new FormData();
  data.set("snapshot", JSON.stringify(snapshot));
  data.set("concurrencyToken", token.toISOString());
  return data;
}

test("a published version refuses direct draft edits", async () => {
  const result = await updateContractTemplateDraft("tpl-1", { blocks: [] });

  assert.equal(result, null);
  assert.deepEqual(writes, []);
});

test("starting, editing and publishing a new draft leaves v1 and its contracts untouched", async () => {
  const v1Before = structuredClone(store.contractTemplateVersion[0]);
  const contractsBefore = structuredClone(store.contract);

  await startNewDraftVersionAction("tpl-1", new FormData());
  const draft = store.contractTemplateVersion.find((v) => v.versionNumber === 2);
  assert.ok(draft, "a new draft version is created, not an edit of v1");
  assert.equal(draft.publishedAt, null);
  assert.deepEqual(draft.snapshot, ORIGINAL, "the draft starts as a copy of v1");

  const token = store.contractTemplate[0]!.updatedAt as Date;
  const saved = await saveContractTemplateDraftAction(
    "tpl-1",
    { status: "idle" },
    saveForm(REWRITTEN, token),
  );
  assert.equal(saved.status, "idle", saved.error);
  // The save is scoped to the unpublished version only.
  assert.deepEqual(argsOf(contractTemplateVersion.updateMany).where, {
    contractTemplateId: "tpl-1",
    publishedAt: null,
  });

  assert.ok(await updateContractTemplateDraft("tpl-1", { variables: [] }));
  await publishContractTemplateVersionFormAction("tpl-1", new FormData());

  assert.deepEqual(draft.snapshot, REWRITTEN, "the edits land on v2");
  assert.ok((draft.publishedAt as unknown) instanceof Date, "v2 is now the published version");

  assert.deepEqual(store.contractTemplateVersion[0], v1Before, "v1 is immutable");
  assert.deepEqual(store.contract, contractsBefore, "contracts keep their exact version");
  assert.equal(
    writes.some((w) => w.id === "ver-1" || w.model === "contract"),
    false,
    "no write may touch the published version or any contract",
  );
  for (const row of store.contract) {
    assert.equal(row.contractTemplateVersionId, "ver-1");
  }
});

test("a second publish never re-stamps an already published version", async () => {
  await startNewDraftVersionAction("tpl-1", new FormData());
  await publishContractTemplateVersionFormAction("tpl-1", new FormData());
  const v2PublishedAt = store.contractTemplateVersion[1]!.publishedAt;

  await publishContractTemplateVersionFormAction("tpl-1", new FormData());

  assert.equal(store.contractTemplateVersion[0]!.publishedAt, PUBLISHED_AT);
  assert.equal(store.contractTemplateVersion[1]!.publishedAt, v2PublishedAt);
});
