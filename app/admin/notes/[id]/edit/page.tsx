import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { requireAdminForPage } from "@/lib/auth/require-admin";
import { deleteNoteAction, saveNoteAction } from "@/lib/notes/actions";
import { getNoteForEdit } from "@/lib/notes/queries";
import { isSlugLocked, NOTE_STATUS_LABELS, noteDisplayStatus } from "@/lib/notes/rules";
import { formatSavedAgo, toNoteDateTimeInput } from "@/lib/notes/time";

import { NoteEditor } from "../../NoteEditor";
import { NoteHead } from "../../NoteHead";

import "@/app/styles/admin-e.css";
import "@/app/styles/marketing-c.css";

export const metadata: Metadata = {
  title: "Edit note",
};

/** A30 (Write) and A31 (Preview tab): edit one note. */
export default async function EditNotePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminForPage();

  const { id } = await params;
  const note = await getNoteForEdit(id);
  if (!note) notFound();

  const now = new Date();
  const status = noteDisplayStatus(note, now);

  return (
    <div className="ad-page">
      <NoteHead crumb="Edit" title="Edit note" sub={NOTE_STATUS_LABELS[status]} />
      {/* Remounts after each save so the fields show what was stored. */}
      <NoteEditor
        key={note.updatedAt.toISOString()}
        action={saveNoteAction.bind(null, note.id)}
        deleteAction={note.status === "DRAFT" ? deleteNoteAction.bind(null, note.id) : undefined}
        status={status}
        slugLocked={isSlugLocked(note)}
        savedLabel={formatSavedAgo(note.updatedAt, now)}
        initialValues={{
          title: note.title,
          slug: note.slug,
          summary: note.summary,
          body: note.body,
          tags: note.tags.join(", "),
          when: note.publishedAt ? "schedule" : "now",
          publishAt: note.publishedAt ? toNoteDateTimeInput(note.publishedAt) : "",
        }}
      />
    </div>
  );
}
