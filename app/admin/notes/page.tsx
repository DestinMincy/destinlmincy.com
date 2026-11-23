import type { Metadata } from "next";
import Link from "next/link";

import { requireAdminForPage } from "@/lib/auth/require-admin";
import { countNotesByFilter, listNotesForAdmin } from "@/lib/notes/queries";
import {
  NOTE_FILTER_LABELS,
  NOTE_FILTERS,
  NOTE_STATUS_LABELS,
  NOTE_STATUS_PILL,
  noteDisplayStatus,
  parseNoteFilter,
  type NoteFilter,
} from "@/lib/notes/rules";
import { formatNoteDay, formatNoteDayTime } from "@/lib/notes/time";

import "@/app/styles/admin-e.css";

export const metadata: Metadata = {
  title: "Notes",
};

const EMPTY: Record<NoteFilter, string> = {
  all: "No notes yet.",
  drafts: "No drafts.",
  scheduled: "No scheduled notes.",
  published: "No published notes.",
};

/** A29: every note, filtered by the pills (one list, server-side ?filter=). */
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[] }>;
}) {
  await requireAdminForPage();

  const filter = parseNoteFilter((await searchParams).filter);
  const now = new Date();
  const [notes, counts] = await Promise.all([
    listNotesForAdmin(filter, now),
    countNotesByFilter(now),
  ]);

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">Notes</h1>
          <p className="ad-page-sub">Articles on the public Notes page</p>
        </div>
        <div className="ad-head__actions">
          <Link href="/blog" className="btn btn--sm btn--secondary">
            View Notes page
          </Link>
          <Link href="/admin/notes/new" className="btn btn--sm btn--primary">
            New note
          </Link>
        </div>
      </div>

      <nav aria-label="Filter notes" className="filter-pills an-pills">
        {NOTE_FILTERS.map((key) => (
          <Link
            key={key}
            href={key === "all" ? "/admin/notes" : `/admin/notes?filter=${key}`}
            className="filter-pill an-pill"
            aria-current={key === filter ? "true" : undefined}
          >
            {NOTE_FILTER_LABELS[key]}
            <span className="tab an-pill__count">{counts[key]}</span>
          </Link>
        ))}
      </nav>

      <div className="panel panel--clip">
        {notes.length === 0 ? (
          <p className="ad-empty">{EMPTY[filter]}</p>
        ) : (
          <table className="tbl an-tbl">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Status</th>
                <th scope="col">Publishes</th>
                <th scope="col">Updated</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {notes.map((note) => {
                const status = noteDisplayStatus(note, now);
                const editHref = `/admin/notes/${note.id}/edit`;
                return (
                  <tr key={note.id}>
                    <td data-label="Title">
                      <Link className="an-title" href={editHref}>
                        {note.title}
                      </Link>
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${NOTE_STATUS_PILL[status]}`}>
                        {NOTE_STATUS_LABELS[status]}
                      </span>
                    </td>
                    <td data-label="Publishes">
                      {note.publishedAt ? (
                        <span className="tab">
                          {status === "PUBLISHED"
                            ? formatNoteDay(note.publishedAt)
                            : formatNoteDayTime(note.publishedAt)}
                        </span>
                      ) : (
                        "None"
                      )}
                    </td>
                    <td data-label="Updated">
                      <span className="tab">{formatNoteDay(note.updatedAt)}</span>
                    </td>
                    <td data-label="" className="an-tbl__edit">
                      <Link
                        className="btn btn--sm btn--quiet"
                        href={editHref}
                        aria-label={`Edit ${note.title}`}
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
