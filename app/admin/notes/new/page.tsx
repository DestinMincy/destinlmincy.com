import type { Metadata } from "next";

import { requireAdminForPage } from "@/lib/auth/require-admin";
import { saveNoteAction } from "@/lib/notes/actions";
import { EMPTY_NOTE_FORM_VALUES } from "@/lib/notes/validation";

import { NoteEditor } from "../NoteEditor";
import { NoteHead } from "../NoteHead";

import "@/app/styles/admin-e.css";
import "@/app/styles/marketing-c.css";

export const metadata: Metadata = {
  title: "New note",
};

/** A30: a new note. Saving it opens /admin/notes/[id]/edit. */
export default async function NewNotePage() {
  await requireAdminForPage();

  return (
    <div className="ad-page">
      <NoteHead crumb="New" title="New note" sub="Draft" />
      <NoteEditor
        action={saveNoteAction.bind(null, null)}
        status="DRAFT"
        slugLocked={false}
        initialValues={EMPTY_NOTE_FORM_VALUES}
        suggestSlug
      />
    </div>
  );
}
