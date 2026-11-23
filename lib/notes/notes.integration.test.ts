import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { prisma } from "@/lib/db/client";

/**
 * Notes against a real database: the server actions' writes (so an unknown
 * field in a Prisma `data` or `where` fails here), the slug lock, and the
 * public and admin filters. Only auth, revalidation and redirect are stubbed.
 */

const revalidatePath = mock.fn<(path: string) => void>();
neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser: async () => ({ id: "admin" }) });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", {
  redirect: (url: string) => {
    throw Object.assign(new Error("REDIRECT"), { url });
  },
});

type Actions = typeof import("./actions");
type Blog = typeof import("@/lib/blog");
type Queries = typeof import("./queries");
let actions: Actions;
let blog: Blog;
let queries: Queries;

const prefix = `itest-notes-${Date.now()}`;
const IDLE = { status: "idle" as const, errors: {} };
const DAY = 24 * 60 * 60 * 1000;

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

function fields(slug: string, extra: Record<string, string> = {}) {
  return {
    title: `Title ${slug}`,
    slug,
    summary: "A short summary.",
    body: "## Heading\n\nBody text.",
    tags: "Integration Test, notes",
    when: "now",
    publishAt: "",
    ...extra,
  };
}

/** Runs a create and returns the new note's id from the redirect URL. */
async function create(slug: string, extra: Record<string, string>): Promise<string> {
  const error = await actions
    .saveNoteAction(null, IDLE, form(fields(slug, extra)))
    .then(() => null, (e: { url?: string }) => e);
  const match = /\/admin\/notes\/([^/]+)\/edit$/.exec(error?.url ?? "");
  assert.ok(match, `create ${slug} should redirect to the editor`);
  return match[1];
}

before(async () => {
  actions = await import("./actions");
  blog = await import("@/lib/blog");
  queries = await import("./queries");
});

after(async () => {
  await prisma.note.deleteMany({ where: { slug: { startsWith: prefix } } });
  await prisma.$disconnect();
});

test("actions write drafts, published and scheduled notes the public reads respect", async () => {
  const draftId = await create(`${prefix}-draft`, { intent: "draft" });
  const liveId = await create(`${prefix}-live`, { intent: "publish" });
  const soonId = await create(`${prefix}-soon`, {
    intent: "publish",
    when: "schedule",
    publishAt: "2099-01-01T09:00",
  });

  const draft = await prisma.note.findUniqueOrThrow({ where: { id: draftId } });
  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.publishedAt, null);
  assert.deepEqual(draft.tags, ["integration-test", "notes"]);

  const live = await prisma.note.findUniqueOrThrow({ where: { id: liveId } });
  assert.equal(live.status, "PUBLISHED");
  assert.ok(live.publishedAt && Math.abs(live.publishedAt.getTime() - Date.now()) < 60_000);

  const soon = await prisma.note.findUniqueOrThrow({ where: { id: soonId } });
  assert.equal(soon.publishedAt?.toISOString(), "2099-01-01T14:00:00.000Z");

  const publicSlugs = (await blog.getAllPosts()).map((p) => p.slug).filter((s) => s.startsWith(prefix));
  assert.deepEqual(publicSlugs, [`${prefix}-live`]);
  assert.ok(await blog.getPostBySlug(`${prefix}-live`));
  assert.equal(await blog.getPostBySlug(`${prefix}-draft`), null);
  assert.equal(await blog.getPostBySlug(`${prefix}-soon`), null);

  const mine = (rows: { slug: string }[]) =>
    rows.map((r) => r.slug).filter((s) => s.startsWith(prefix));
  assert.deepEqual(mine(await queries.listNotesForAdmin("drafts")), [`${prefix}-draft`]);
  assert.deepEqual(mine(await queries.listNotesForAdmin("scheduled")), [`${prefix}-soon`]);
  assert.deepEqual(mine(await queries.listNotesForAdmin("published")), [`${prefix}-live`]);
  assert.deepEqual(mine(await queries.listNotesForAdmin("all")), [
    `${prefix}-draft`,
    `${prefix}-soon`,
    `${prefix}-live`,
  ]);
  const counts = await queries.countNotesByFilter();
  assert.equal(counts.all, counts.drafts + counts.scheduled + counts.published);
});

test("a scheduled note goes public once its time passes, with no write", async () => {
  const id = await create(`${prefix}-due`, { intent: "publish" });
  await prisma.note.update({ where: { id }, data: { publishedAt: new Date(Date.now() + DAY) } });
  assert.equal(await blog.getPostBySlug(`${prefix}-due`), null);
  await prisma.note.update({ where: { id }, data: { publishedAt: new Date(Date.now() - 1000) } });
  assert.ok(await blog.getPostBySlug(`${prefix}-due`));
});

test("slug: editable on a draft, locked once published, unique", async () => {
  const id = await create(`${prefix}-rename`, { intent: "draft" });

  const renamed = await actions.saveNoteAction(
    id,
    IDLE,
    form(fields(`${prefix}-renamed`, { intent: "publish" })),
  );
  assert.equal(renamed.status, "idle");
  const published = await prisma.note.findUniqueOrThrow({ where: { id } });
  assert.equal(published.slug, `${prefix}-renamed`);
  assert.equal(published.status, "PUBLISHED");

  const locked = await actions.saveNoteAction(
    id,
    IDLE,
    form(fields(`${prefix}-again`, { intent: "publish" })),
  );
  assert.match(locked.errors.slug ?? "", /locked/);
  assert.equal((await prisma.note.findUniqueOrThrow({ where: { id } })).slug, `${prefix}-renamed`);

  const clash = await actions.saveNoteAction(
    null,
    IDLE,
    form(fields(`${prefix}-renamed`, { intent: "draft" })),
  );
  assert.match(clash.errors.slug ?? "", /already uses/);

  // Unpublish keeps the slug and the chosen date.
  const unpublished = await actions.saveNoteAction(
    id,
    IDLE,
    form(fields(`${prefix}-renamed`, { intent: "draft", when: "schedule", publishAt: "2026-06-15T08:00" })),
  );
  assert.equal(unpublished.status, "idle");
  const draft = await prisma.note.findUniqueOrThrow({ where: { id } });
  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.publishedAt?.toISOString(), "2026-06-15T12:00:00.000Z");
  assert.ok(revalidatePath.mock.calls.some((c) => c.arguments[0] === `/blog/${prefix}-renamed`));
});

test("delete removes a draft and refuses a published note", async () => {
  const liveId = await create(`${prefix}-keep`, { intent: "publish" });
  const refused = await actions.deleteNoteAction(liveId, {}, form({}));
  assert.match(refused.error ?? "", /Only a draft/);
  assert.ok(await prisma.note.findUnique({ where: { id: liveId } }));

  const draftId = await create(`${prefix}-gone`, { intent: "draft" });
  await assert.rejects(actions.deleteNoteAction(draftId, {}, form({})), /REDIRECT/);
  assert.equal(await prisma.note.findUnique({ where: { id: draftId } }), null);
});
