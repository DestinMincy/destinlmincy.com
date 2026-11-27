import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import { noteFilterWhere, type NoteFilter } from "@/lib/notes/rules";

/** Admin reads for Notes (A29 to A31). Callers check the admin first. */

const LIST_SELECT = {
  id: true,
  title: true,
  slug: true,
  status: true,
  publishedAt: true,
  updatedAt: true,
} as const satisfies Prisma.NoteSelect;

/**
 * A29: drafts first, then by publish time with scheduled notes (latest
 * publishedAt) above live ones, newest edit breaking ties.
 */
export async function listNotesForAdmin(filter: NoteFilter, now: Date = new Date()) {
  return prisma.note.findMany({
    where: noteFilterWhere(filter, now),
    orderBy: [
      { status: "asc" },
      { publishedAt: { sort: "desc", nulls: "first" } },
      { updatedAt: "desc" },
    ],
    select: LIST_SELECT,
  });
}

export type AdminNoteRow = Awaited<ReturnType<typeof listNotesForAdmin>>[number];

/**
 * Counts for the A29 filter pills, from one read of two columns. The tally
 * follows `noteFilterWhere`: Scheduled and Published split on publishedAt.
 */
export async function countNotesByFilter(
  now: Date = new Date(),
): Promise<Record<NoteFilter, number>> {
  const notes = await prisma.note.findMany({ select: { status: true, publishedAt: true } });
  const counts = { all: notes.length, drafts: 0, scheduled: 0, published: 0 };
  for (const note of notes) {
    if (note.status === "DRAFT") counts.drafts += 1;
    else if (note.publishedAt && note.publishedAt > now) counts.scheduled += 1;
    else if (note.publishedAt) counts.published += 1;
  }
  return counts;
}

/** A30/A31: one note for the editor, or null. */
export async function getNoteForEdit(id: string) {
  return prisma.note.findUnique({ where: { id } });
}
