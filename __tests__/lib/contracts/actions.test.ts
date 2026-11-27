import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * Contract generation and draft saving, exercised through the real server
 * actions. Prisma, the PDF renderer, S3 and the draft-save query are stubbed.
 */
const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();
const generateContractPdf = mock.fn<(options: unknown) => Promise<Buffer>>();
const uploadToPrivateS3 = mock.fn<
  (key: string, body: Buffer, contentType: string) => Promise<{ bucket: string; key: string }>
>();
const downloadFromPrivateS3 = mock.fn<(key: string) => Promise<Buffer>>();
const deleteFromPrivateS3 = mock.fn<(key: string) => Promise<void>>(async () => undefined);
const sendEnvelopeForSigning = mock.fn<(options: unknown) => Promise<unknown>>();
const saveContractTemplateDraftSnapshot =
  mock.fn<(...args: unknown[]) => Promise<unknown>>();

const contract = prismaModel("create");
const contractTemplateVersion = prismaModel("findFirst");
const clientRelationship = prismaModel("findUnique");

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", {
  namedExports: { prisma: { contract, contractTemplateVersion, clientRelationship } },
});
mock.module("@/lib/pdf/generate", { namedExports: { generateContractPdf } });
mock.module("@/lib/storage/s3", {
  namedExports: { uploadToPrivateS3, downloadFromPrivateS3, deleteFromPrivateS3 },
});
mock.module("@/lib/docusign/client", { namedExports: { sendEnvelopeForSigning } });
mock.module("@/lib/contracts/queries", {
  namedExports: { saveContractTemplateDraftSnapshot },
});

type Actions = typeof import("@/lib/contracts/actions");

let createContractFormAction: Actions["createContractFormAction"];
let saveContractTemplateDraftAction: Actions["saveContractTemplateDraftAction"];

const REL_ID = "rel-1";
const TEMPLATE_ID = "tpl-1";
const TOKEN = "2026-10-15T12:00:00.000Z";

const PUBLISHED_VERSION = {
  snapshot: {
    blocks: [{ id: "b1", type: "paragraph", content: "Scope", order: 0 }],
    variables: [
      { key: "projectName", label: "Project name", required: true },
      { key: "poNumber", label: "PO number", required: false },
    ],
  },
  versionNumber: 2,
  contractTemplate: { name: "Services agreement" },
};

before(async () => {
  ({ createContractFormAction, saveContractTemplateDraftAction } = await import(
    "@/lib/contracts/actions"
  ));
});

beforeEach(() => {
  resetModels(contract, contractTemplateVersion, clientRelationship);
  for (const fn of [
    getAdminUser,
    revalidatePath,
    redirect,
    generateContractPdf,
    uploadToPrivateS3,
    deleteFromPrivateS3,
    saveContractTemplateDraftSnapshot,
  ]) {
    fn.mock.resetCalls();
  }

  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  redirect.mock.mockImplementation((_url: string) => {
    throw new Error("REDIRECT");
  });
  contractTemplateVersion.findFirst.mock.mockImplementation(
    async () => PUBLISHED_VERSION,
  );
  clientRelationship.findUnique.mock.mockImplementation(async () => ({ id: REL_ID }));
  contract.create.mock.mockImplementation(async () => ({ id: "contract-1" }));
  generateContractPdf.mock.mockImplementation(async () => Buffer.from("%PDF-1.7"));
  uploadToPrivateS3.mock.mockImplementation(async (key: string) => ({
    bucket: "contracts-bucket",
    key,
  }));
  saveContractTemplateDraftSnapshot.mock.mockImplementation(async () => ({
    status: "saved",
    concurrencyToken: "2026-10-15T12:05:00.000Z",
  }));

  process.env.AWS_REGION = "us-east-1";
  process.env.S3_PRIVATE_BUCKET = "contracts-bucket";
});

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

/** Silences the expected `console.error` from a failed step. */
async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const consoleError = mock.method(console, "error", () => undefined);
  try {
    return await run();
  } finally {
    consoleError.mock.restore();
  }
}

// ── createContractFormAction ─────────────────────────────────────────────────

const GENERATE_FIELDS = {
  templateId: TEMPLATE_ID,
  versionId: "ver-1",
  signerEmail: "Client@Example.com",
  var_projectName: "Site rebuild",
};

function generate(fields: Record<string, string> = GENERATE_FIELDS) {
  return createContractFormAction(REL_ID, { status: "idle" }, form(fields));
}

/** A failed generation creates no row and touches neither S3 nor the cache. */
function assertNoContractCreated(): void {
  assert.equal(contract.create.mock.callCount(), 0, "no Contract row may be created");
  assert.equal(redirect.mock.callCount(), 0);
}

test("generation stores the PDF in S3 and only then creates the contract", async () => {
  const state = await generate();

  assert.equal(generateContractPdf.mock.callCount(), 1);
  assert.equal(uploadToPrivateS3.mock.callCount(), 1);
  const [key] = uploadToPrivateS3.mock.calls[0]?.arguments ?? [];
  assert.match(String(key), /^contracts\/rel-1\/.+\.pdf$/);

  const created = contract.create.mock.calls[0]?.arguments[0] as {
    data: Record<string, unknown>;
  };
  assert.equal(created.data.signerEmail, "client@example.com");
  assert.equal(created.data.s3Key, key);
  assert.equal(created.data.s3Bucket, "contracts-bucket");
  // A19 keeps the result on the page instead of redirecting to the table.
  assert.equal(redirect.mock.callCount(), 0);
  assert.equal(state.status, "generated");
  assert.deepEqual(state.generated, {
    id: "contract-1",
    title: "Services agreement",
    versionNumber: 2,
  });
});

test("a contract takes the template's name as its title unless one is typed", async () => {
  await generate();
  assert.equal(argsOf(contract.create).data.title, "Services agreement");
  const [pdfOptions] = generateContractPdf.mock.calls[0]?.arguments ?? [];
  assert.equal((pdfOptions as { title: string }).title, "Services agreement");
});

test("a typed contract title is stored and printed on the PDF", async () => {
  const state = await generate({
    ...GENERATE_FIELDS,
    title: "  Order system agreement  ",
  });

  assert.equal(argsOf(contract.create).data.title, "Order system agreement");
  const [pdfOptions] = generateContractPdf.mock.calls[0]?.arguments ?? [];
  assert.equal((pdfOptions as { title: string }).title, "Order system agreement");
  assert.equal(state.generated?.title, "Order system agreement");
});

test("a contract title over 200 characters is refused before anything is rendered", async () => {
  const state = await generate({ ...GENERATE_FIELDS, title: "A".repeat(201) });

  assert.equal(state.status, "error");
  assert.equal(state.error, "Contract title must be 200 characters or fewer.");
  assert.equal(generateContractPdf.mock.callCount(), 0);
  assertNoContractCreated();
});

test("a missing required variable returns an error and creates nothing", async () => {
  const state = await generate({ versionId: "ver-1", signerEmail: "client@example.com" });

  assert.equal(state.status, "error");
  assert.equal(state.error, "Fill in the required fields: Project name.");
  assert.equal(state.values?.signerEmail, "client@example.com");
  assert.equal(generateContractPdf.mock.callCount(), 0);
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
  assertNoContractCreated();
});

test("only the version's own variables reach the PDF and the stored contract", async () => {
  await generate({
    ...GENERATE_FIELDS,
    var_poNumber: " PO-77 ",
    var_notInTemplate: "x".repeat(50_000),
    var___proto__: "polluted",
  });

  const expected = { projectName: "Site rebuild", poNumber: "PO-77" };
  const [pdfOptions] = generateContractPdf.mock.calls[0]?.arguments ?? [];
  assert.deepEqual((pdfOptions as { fieldValues: unknown }).fieldValues, expected);
  assert.deepEqual(argsOf(contract.create).data.fieldValues, expected);
});

test("a variable value over 2,000 characters is refused before anything is rendered", async () => {
  const state = await generate({ ...GENERATE_FIELDS, var_poNumber: "9".repeat(2001) });

  assert.equal(state.status, "error");
  assert.equal(state.error, "PO number must be 2,000 characters or fewer.");
  assert.equal(generateContractPdf.mock.callCount(), 0);
  assertNoContractCreated();
});

test("a required variable named like an Object.prototype member is still required", async () => {
  contractTemplateVersion.findFirst.mock.mockImplementation(async () => ({
    ...PUBLISHED_VERSION,
    snapshot: {
      blocks: [{ id: "b1", type: "variable", content: "constructor", order: 0 }],
      variables: [{ key: "constructor", label: "", required: true }],
    },
  }));

  const state = await generate({ versionId: "ver-1", signerEmail: "client@example.com" });

  assert.equal(state.error, "Fill in the required fields: constructor.");
  assertNoContractCreated();
});

test("an unset AWS_REGION returns an error and creates nothing", async () => {
  delete process.env.AWS_REGION;

  const state = await generate();

  assert.equal(state.status, "error");
  assert.match(state.error ?? "", /AWS_REGION and S3_PRIVATE_BUCKET/);
  assert.equal(generateContractPdf.mock.callCount(), 0);
  assertNoContractCreated();
});

test("an unset S3_PRIVATE_BUCKET returns an error and creates nothing", async () => {
  delete process.env.S3_PRIVATE_BUCKET;

  const state = await generate();

  assert.equal(state.status, "error");
  assert.match(state.error ?? "", /AWS_REGION and S3_PRIVATE_BUCKET/);
  assertNoContractCreated();
});

test("a PDF render failure returns an error and creates nothing", async () => {
  generateContractPdf.mock.mockImplementation(async () => {
    throw new Error("renderer crashed");
  });

  const state = await quietly(() => generate());

  assert.equal(state.status, "error");
  assert.equal(
    state.error,
    "The contract PDF could not be generated. No contract was created.",
  );
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
  assertNoContractCreated();
});

test("an S3 upload failure returns an error and creates nothing", async () => {
  uploadToPrivateS3.mock.mockImplementation(async () => {
    throw new Error("AccessDenied");
  });

  const state = await quietly(() => generate());

  assert.equal(state.status, "error");
  assert.match(state.error ?? "", /could not be stored in S3/);
  assert.deepEqual(state.values?.fields, { projectName: "Site rebuild" });
  assertNoContractCreated();
});

test("a failed contract insert removes the uploaded PDF instead of orphaning it", async () => {
  contract.create.mock.mockImplementation(async () => {
    throw new Error("connection reset");
  });

  const state = await quietly(() => generate());

  assert.equal(state.status, "error");
  const [uploadedKey] = uploadToPrivateS3.mock.calls[0]?.arguments ?? [];
  assert.deepEqual(deleteFromPrivateS3.mock.calls[0]?.arguments, [uploadedKey]);
  assert.equal(redirect.mock.callCount(), 0);
});

test("generation reads a published version of a non-archived global template", async () => {
  await generate();

  const { where } = argsOf(contractTemplateVersion.findFirst);
  assert.deepEqual(where, {
    id: "ver-1",
    contractTemplateId: TEMPLATE_ID,
    publishedAt: { not: null },
    contractTemplate: { status: { not: "ARCHIVED" } },
  });
  const created = argsOf(contract.create).data;
  assert.equal(created.clientRelationshipId, REL_ID);
  assert.equal(created.contractTemplateVersionId, "ver-1");
});

test("generation works from the version alone when no template is posted", async () => {
  const { templateId: _omit, ...fields } = GENERATE_FIELDS;

  await generate(fields);

  const { where } = argsOf(contractTemplateVersion.findFirst);
  assert.equal("contractTemplateId" in where, false);
  assert.equal(where.id, "ver-1");
});

test("a draft, archived-template or foreign version creates nothing", async () => {
  contractTemplateVersion.findFirst.mock.mockImplementation(async () => null);

  const state = await generate();

  assert.equal(state.status, "error");
  assert.match(state.error ?? "", /not published, or its template is archived/);
  assert.equal(generateContractPdf.mock.callCount(), 0);
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
  assertNoContractCreated();
});

test("generation for a missing relationship creates nothing", async () => {
  clientRelationship.findUnique.mock.mockImplementation(async () => null);

  const state = await generate();

  assert.equal(state.status, "error");
  assert.equal(state.error, "That relationship no longer exists.");
  assert.equal(generateContractPdf.mock.callCount(), 0);
  assertNoContractCreated();
});

test("generation refuses a non-admin before reading anything", async () => {
  getAdminUser.mock.mockImplementation(async () => null);

  const state = await generate();

  assert.equal(state.status, "error");
  assert.equal(contractTemplateVersion.findFirst.mock.callCount(), 0);
  assertNoContractCreated();
});

// ── saveContractTemplateDraftAction ──────────────────────────────────────────

function saveDraft(snapshot: unknown, token: string | null = TOKEN) {
  const data = form({ snapshot: JSON.stringify(snapshot) });
  if (token !== null) data.set("concurrencyToken", token);
  return saveContractTemplateDraftAction(TEMPLATE_ID, { status: "idle" }, data);
}

const VALID_SNAPSHOT = {
  blocks: [{ id: "b1", type: "clause", content: "Payment terms", order: 0 }],
  variables: [{ key: "projectName", label: "Project name", required: true }],
};

const INVALID_SNAPSHOTS: [name: string, snapshot: unknown][] = [
  ["blocks is not an array", { blocks: {}, variables: [] }],
  ["variables is not an array", { blocks: [], variables: "projectName" }],
  [
    "a block type outside the five",
    { blocks: [{ id: "b1", type: "table", content: "", order: 0 }], variables: [] },
  ],
  [
    "a variable with an empty key",
    { blocks: [], variables: [{ key: "  ", label: "Blank", required: false }] },
  ],
  [
    "duplicate variable keys",
    {
      blocks: [],
      variables: [
        { key: "projectName", label: "Project", required: true },
        { key: "projectName", label: "Project again", required: false },
      ],
    },
  ],
];

for (const [name, snapshot] of INVALID_SNAPSHOTS) {
  test(`saving a draft rejects ${name} and leaves the draft alone`, async () => {
    const state = await saveDraft(snapshot);

    assert.equal(state.status, "error");
    assert.ok(state.error, "the editor must show why the save failed");
    assert.equal(
      saveContractTemplateDraftSnapshot.mock.callCount(),
      0,
      "an invalid snapshot must never reach the database",
    );
  });
}

test("saving a draft passes the validated snapshot and the token through", async () => {
  const state = await saveDraft(VALID_SNAPSHOT);

  assert.deepEqual(state, {
    status: "idle",
    concurrencyToken: "2026-10-15T12:05:00.000Z",
  });
  const [templateId, snapshot, expected] =
    saveContractTemplateDraftSnapshot.mock.calls[0]?.arguments ?? [];
  assert.equal(templateId, TEMPLATE_ID);
  assert.deepEqual(snapshot, VALID_SNAPSHOT);
  assert.equal((expected as Date).toISOString(), TOKEN);
});

test("saving a draft with a stale token returns an error", async () => {
  saveContractTemplateDraftSnapshot.mock.mockImplementation(async () => ({
    status: "stale",
  }));

  const state = await saveDraft(VALID_SNAPSHOT);

  assert.equal(state.status, "error");
  assert.match(state.error ?? "", /changed after you opened it/);
});

test("saving a draft without a token is rejected before any write", async () => {
  const state = await saveDraft(VALID_SNAPSHOT, null);

  assert.equal(state.status, "error");
  assert.equal(saveContractTemplateDraftSnapshot.mock.callCount(), 0);
});
