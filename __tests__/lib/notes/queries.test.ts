import assert from "node:assert/strict";
import test, { before, mock } from "node:test";

import { neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel } from "@/__tests__/helpers/prisma-mock";

const note = prismaModel("findMany");

neutraliseServerOnly();
mock.module("@/lib/db/client", { namedExports: { prisma: { note } } });

let countNotesByFilter: typeof import("@/lib/notes/queries").countNotesByFilter;

before(async () => {
  ({ countNotesByFilter } = await import("@/lib/notes/queries"));
});

test("countNotesByFilter tallies every pill from one query", async () => {
  const now = new Date("2026-11-23T15:00:00Z");
  note.findMany.mock.mockImplementation(async () => [
    { status: "DRAFT", publishedAt: null },
    { status: "DRAFT", publishedAt: new Date("2026-12-02T14:00:00Z") },
    { status: "PUBLISHED", publishedAt: new Date("2026-12-02T14:00:00Z") },
    { status: "PUBLISHED", publishedAt: now },
    { status: "PUBLISHED", publishedAt: new Date("2026-06-15T12:00:00Z") },
  ]);

  assert.deepEqual(await countNotesByFilter(now), {
    all: 5,
    drafts: 2,
    scheduled: 1,
    published: 2,
  });
  assert.equal(note.findMany.mock.callCount(), 1);
  assert.deepEqual(argsOf(note.findMany).select, { status: true, publishedAt: true });
});
