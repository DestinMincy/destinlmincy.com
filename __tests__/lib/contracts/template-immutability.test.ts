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

const contractTemplate = prismaModel(
  "findFirst",
  "findUnique",
  "create",
  "update",
  "updateMany",
);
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
      // A transaction that throws is rolled back: the store and the write
      // log go back to what they were when it began.
      $transaction: async (run: (tx: typeof client) => Promise<unknown>) => {
        const saved = structuredClone(store);
        const writeCount = writes.length;
        try {
          return await run(client);
        } catch (error) {
          Object.assign(store, saved);
          writes.length = writeCount;
          throw error;
        }
      },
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
let createContractTemplateAction: Actions["createContractTemplateAction"];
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
    createContractTemplateAction,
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

// ── Publishing checks the template's status ──────────────────────────────────

test("an archived template is never republished, even with an unpublished version", async () => {
  await startNewDraftVersionAction("tpl-1", new FormData());
  store.contractTemplate[0]!.status = "ARCHIVED";
  writes.length = 0;

  await publishContractTemplateVersionFormAction("tpl-1", new FormData());

  assert.equal(store.contractTemplate[0]!.status, "ARCHIVED");
  assert.equal(store.contractTemplateVersion[1]!.publishedAt, null);
  assert.deepEqual(writes, [], "nothing may be written for an archived template");
});

// ── A18: Publish from the editor ─────────────────────────────────────────────

function publishForm(snapshot: unknown, token: Date): FormData {
  const data = saveForm(snapshot, token);
  data.set("intent", "publish");
  return data;
}

test("Publish in the editor saves the draft and then publishes it", async () => {
  await startNewDraftVersionAction("tpl-1", new FormData());
  const token = store.contractTemplate[0]!.updatedAt as Date;

  await assert.rejects(
    saveContractTemplateDraftAction("tpl-1", { status: "idle" }, publishForm(REWRITTEN, token)),
    /REDIRECT/,
    "a successful publish leaves the editor for the template page",
  );

  const v2 = store.contractTemplateVersion[1]!;
  assert.deepEqual(v2.snapshot, REWRITTEN, "what was on screen is what is published");
  assert.ok((v2.publishedAt as unknown) instanceof Date);
  assert.equal(store.contractTemplate[0]!.status, "PUBLISHED");
});

test("Publish is refused with the reasons, and the draft is still saved", async () => {
  await startNewDraftVersionAction("tpl-1", new FormData());
  const token = store.contractTemplate[0]!.updatedAt as Date;
  const blocked = {
    ...REWRITTEN,
    variables: [
      ...REWRITTEN.variables,
      { key: "startDate", label: "Start date", required: false },
    ],
  };

  const state = await saveContractTemplateDraftAction(
    "tpl-1",
    { status: "idle" },
    publishForm(blocked, token),
  );

  assert.equal(state.status, "error");
  assert.deepEqual(state.publishBlockers, [
    "“startDate” is defined but never used. Use it or remove it.",
  ]);
  assert.ok(state.concurrencyToken, "the save went through, so the editor gets a fresh token");
  const v2 = store.contractTemplateVersion[1]!;
  assert.deepEqual(v2.snapshot, blocked);
  assert.equal(v2.publishedAt, null);
  assert.equal(store.contractTemplate[0]!.status, "DRAFT");
});

// ── A16: Start from ──────────────────────────────────────────────────────────

function createForm(name: string, startFrom = ""): FormData {
  const data = new FormData();
  data.set("name", name);
  data.set("startFrom", startFrom);
  return data;
}

const IDLE_CREATE = {
  status: "idle" as const,
  values: { name: "", startFrom: "" },
  errors: {},
};

test("a blank template starts with an empty draft v1", async () => {
  await assert.rejects(
    createContractTemplateAction(IDLE_CREATE, createForm("Care plan")),
    /REDIRECT/,
  );

  const created = store.contractTemplate[1]!;
  assert.equal(created.name, "Care plan");
  assert.equal(created.status, "DRAFT");
  const draft = store.contractTemplateVersion.find((v) => v.contractTemplateId === created.id);
  assert.deepEqual(draft?.snapshot, { blocks: [], variables: [] });
  assert.equal(draft?.versionNumber, 1);
  assert.equal(draft?.publishedAt, null);
});

test("Start from copies a published version into a new draft and never touches the source", async () => {
  const v1Before = structuredClone(store.contractTemplateVersion[0]);

  await assert.rejects(
    createContractTemplateAction(IDLE_CREATE, createForm("Web app build, retail", "ver-1")),
    /REDIRECT/,
  );

  const created = store.contractTemplate[1]!;
  const draft = store.contractTemplateVersion.find((v) => v.contractTemplateId === created.id);
  assert.deepEqual(draft?.snapshot, ORIGINAL);
  assert.equal(draft?.publishedAt, null, "the copy is a draft, whatever the source was");
  assert.deepEqual(store.contractTemplateVersion[0], v1Before, "the source version is immutable");
  assert.equal(
    writes.some((w) => w.id === "ver-1" || w.id === "tpl-1"),
    false,
    "the source template and version are only read",
  );
});

test("a copied draft gets typed fee amounts where the old text converts losslessly", async () => {
  const legacyFees = (amount: string) => ({
    id: `f-${amount}`,
    type: "feeSchedule",
    content: "Fees",
    order: 1,
    data: {
      kind: "feeSchedule",
      items: [{ label: "Deposit", amount, dueOn: "On signing" }],
    },
  });
  const source = {
    blocks: [...ORIGINAL.blocks, legacyFees("3600"), legacyFees("{{depositAmount}}")],
    variables: [
      ...ORIGINAL.variables,
      { key: "depositAmount", label: "Deposit amount", required: true },
    ],
  };
  store.contractTemplateVersion[0]!.snapshot = structuredClone(source);

  await assert.rejects(
    createContractTemplateAction(IDLE_CREATE, createForm("Copy", "ver-1")),
    /REDIRECT/,
  );

  const draft = store.contractTemplateVersion[1]!.snapshot as typeof source;
  assert.deepEqual((draft.blocks[1] as { data?: unknown } | undefined)?.data, {
    kind: "feeSchedule",
    currency: "USD",
    items: [{ label: "Deposit", amountCents: 360000, dueOn: "On signing" }],
  });
  // A {{variable}} amount cannot become a number: carried over as stored.
  assert.deepEqual(
    (draft.blocks[2] as { data?: unknown } | undefined)?.data,
    (source.blocks[2] as { data?: unknown } | undefined)?.data,
  );
  // The published source keeps its text amounts.
  assert.deepEqual(store.contractTemplateVersion[0]!.snapshot, source);
});

test("an archived template cannot be used as a starting point", async () => {
  store.contractTemplate[0]!.status = "ARCHIVED";

  const state = await createContractTemplateAction(
    IDLE_CREATE,
    createForm("Copy", "ver-1"),
  );

  assert.equal(state.status, "error");
  assert.equal(
    state.formError,
    "That template is no longer available. Choose another to start from.",
  );
  assert.equal(store.contractTemplate.length, 1, "no template is created");
  assert.equal(store.contractTemplateVersion.length, 1);
});
