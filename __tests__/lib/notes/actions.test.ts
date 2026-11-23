import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const revalidatePath = mock.fn<(path: string) => void>();
const redirect = mock.fn<(url: string) => never>();

const note = prismaModel("create", "findUnique", "updateMany", "deleteMany");

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", { redirect });
mock.module("@/lib/db/client", { namedExports: { prisma: { note } } });

type Actions = typeof import("@/lib/notes/actions");
let saveNoteAction: Actions["saveNoteAction"];
let deleteNoteAction: Actions["deleteNoteAction"];
let previewNoteAction: Actions["previewNoteAction"];

const IDLE = { status: "idle" as const, errors: {} };
const NOTE_ID = "note-1";
const VALID = {
  title: "Five chores",
  slug: "five-chores",
  summary: "The repeatable work I hand to an agent first.",
  body: "Body.",
  tags: "AI Agents, business",
  when: "now",
  publishAt: "",
};

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

function revalidated(): string[] {
  return revalidatePath.mock.calls.map((call) => call.arguments[0]);
}

before(async () => {
  ({ saveNoteAction, deleteNoteAction, previewNoteAction } = await import("@/lib/notes/actions"));
});

beforeEach(() => {
  resetModels(note);
  revalidatePath.mock.resetCalls();
  redirect.mock.resetCalls();
  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  redirect.mock.mockImplementation((_url: string) => {
    throw new Error("REDIRECT");
  });
  note.create.mock.mockImplementation(async () => ({ id: NOTE_ID }));
  note.updateMany.mock.mockImplementation(async () => ({ count: 1 }));
  note.deleteMany.mock.mockImplementation(async () => ({ count: 1 }));
});

test("every action refuses non-admins before touching the database", async () => {
  getAdminUser.mock.mockImplementation(async () => null);

  const saved = await saveNoteAction(null, IDLE, form({ ...VALID, intent: "publish" }));
  assert.match(saved.formError ?? "", /not authorized/i);
  const deleted = await deleteNoteAction(NOTE_ID, {}, form({}));
  assert.match(deleted.error ?? "", /not authorized/i);
  const preview = await previewNoteAction("# Hi");
  assert.equal(preview.ok, false);

  assert.equal(note.create.mock.calls.length, 0);
  assert.equal(note.findUnique.mock.calls.length, 0);
  assert.equal(note.deleteMany.mock.calls.length, 0);
});

test("create draft: stores normalised tags, no publish date, and opens the editor", async () => {
  await assert.rejects(saveNoteAction(null, IDLE, form({ ...VALID, intent: "draft" })), /REDIRECT/);
  const { data } = argsOf(note.create);
  assert.equal(data.status, "DRAFT");
  assert.equal(data.publishedAt, null);
  assert.deepEqual(data.tags, ["ai-agents", "business"]);
  assert.equal(redirect.mock.calls[0].arguments[0], `/admin/notes/${NOTE_ID}/edit`);
  assert.ok(!revalidated().includes("/blog"), "a draft does not touch public pages");
});

test("publish with no date sets publishedAt to now and revalidates the public pages", async () => {
  const start = Date.now();
  await assert.rejects(saveNoteAction(null, IDLE, form({ ...VALID, intent: "publish" })), /REDIRECT/);
  const { data } = argsOf(note.create);
  assert.equal(data.status, "PUBLISHED");
  assert.ok(data.publishedAt instanceof Date);
  assert.ok((data.publishedAt as Date).getTime() >= start);
  for (const path of ["/blog", "/blog/five-chores", "/blog/feed.xml", "/sitemap.xml"]) {
    assert.ok(revalidated().includes(path), `${path} should be revalidated`);
  }
});

test("schedule: publishes with the chosen wall-clock time", async () => {
  await assert.rejects(
    saveNoteAction(
      null,
      IDLE,
      form({ ...VALID, intent: "publish", when: "schedule", publishAt: "2026-12-02T09:00" }),
    ),
    /REDIRECT/,
  );
  const { data } = argsOf(note.create);
  assert.equal((data.publishedAt as Date).toISOString(), "2026-12-02T14:00:00.000Z");
});

test("slug lock: a published note's slug change is rejected on the server", async () => {
  note.findUnique.mock.mockImplementation(async () => ({
    id: NOTE_ID,
    slug: "five-chores",
    status: "PUBLISHED",
  }));
  const result = await saveNoteAction(
    NOTE_ID,
    IDLE,
    form({ ...VALID, slug: "five-chores-v2", intent: "publish" }),
  );
  assert.equal(result.status, "error");
  assert.match(result.errors.slug ?? "", /locked/);
  assert.equal(note.updateMany.mock.calls.length, 0);
});

test("slug lock: unpublishing still cannot change the slug in the same save", async () => {
  note.findUnique.mock.mockImplementation(async () => ({
    id: NOTE_ID,
    slug: "five-chores",
    status: "PUBLISHED",
  }));
  const result = await saveNoteAction(NOTE_ID, IDLE, form({ ...VALID, slug: "other", intent: "draft" }));
  assert.match(result.errors.slug ?? "", /locked/);
});

test("a draft's slug can change, guarded against a concurrent publish", async () => {
  note.findUnique.mock.mockImplementation(async () => ({
    id: NOTE_ID,
    slug: "old-slug",
    status: "DRAFT",
  }));
  const result = await saveNoteAction(NOTE_ID, IDLE, form({ ...VALID, intent: "draft" }));
  assert.equal(result.status, "idle");
  const { where, data } = argsOf(note.updateMany);
  assert.deepEqual(where, { id: NOTE_ID, status: "DRAFT" });
  assert.equal(data.slug, "five-chores");
  assert.ok(revalidated().includes(`/admin/notes/${NOTE_ID}/edit`));
});

test("unpublishing a published note revalidates the public pages", async () => {
  note.findUnique.mock.mockImplementation(async () => ({
    id: NOTE_ID,
    slug: "five-chores",
    status: "PUBLISHED",
  }));
  const result = await saveNoteAction(NOTE_ID, IDLE, form({ ...VALID, intent: "draft" }));
  assert.equal(result.status, "idle");
  assert.equal(argsOf(note.updateMany).data.status, "DRAFT");
  assert.ok(revalidated().includes("/blog/five-chores"));
  assert.ok(revalidated().includes("/sitemap.xml"));
});

test("a duplicate slug is a slug error, not a crash", async () => {
  note.create.mock.mockImplementation(async () => {
    throw Object.assign(new Error("Unique constraint"), { code: "P2002" });
  });
  const result = await saveNoteAction(null, IDLE, form({ ...VALID, intent: "draft" }));
  assert.match(result.errors.slug ?? "", /already uses/);
});

test("validation errors come back with the typed values", async () => {
  const result = await saveNoteAction(null, IDLE, form({ ...VALID, summary: "", intent: "draft" }));
  assert.equal(result.status, "error");
  assert.ok(result.errors.summary);
  assert.equal(result.values?.title, VALID.title);
  assert.equal(note.create.mock.calls.length, 0);
});

test("delete removes drafts only", async () => {
  await assert.rejects(deleteNoteAction(NOTE_ID, {}, form({})), /REDIRECT/);
  assert.deepEqual(argsOf(note.deleteMany).where, { id: NOTE_ID, status: "DRAFT" });

  note.deleteMany.mock.mockImplementation(async () => ({ count: 0 }));
  const result = await deleteNoteAction(NOTE_ID, {}, form({}));
  assert.match(result.error ?? "", /Only a draft/);
});

test("preview renders with the public renderer", async () => {
  const result = await previewNoteAction("## Heading\n\nText");
  assert.deepEqual(result, { ok: true, html: "<h2>Heading</h2>\n<p>Text</p>\n" });
});
