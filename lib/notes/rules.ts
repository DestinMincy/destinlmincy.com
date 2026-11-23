import type { NoteStatus } from "@/lib/generated/prisma/enums";
import type { NoteWhereInput } from "@/lib/generated/prisma/models/Note";

/**
 * Notes status rules (Unit 17, data change 3).
 *
 * A note is DRAFT or PUBLISHED. A PUBLISHED note whose publishedAt is still
 * in the future reads as Scheduled, and the public pages show only PUBLISHED
 * notes whose publishedAt has passed. No cron flips anything: the public
 * reads compare against the request time.
 */
export type NoteDisplayStatus = "DRAFT" | "SCHEDULED" | "PUBLISHED";

export const NOTE_STATUS_LABELS: Record<NoteDisplayStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
};

/** Pill tone per status (A29, A30): neutral draft, blue scheduled, green live. */
export const NOTE_STATUS_PILL: Record<NoteDisplayStatus, string> = {
  DRAFT: "pill--neutral",
  SCHEDULED: "pill--blue",
  PUBLISHED: "pill--ok",
};

interface StatusFields {
  status: NoteStatus;
  publishedAt: Date | null;
}

export function noteDisplayStatus(
  note: StatusFields,
  now: Date = new Date(),
): NoteDisplayStatus {
  if (note.status !== "PUBLISHED") return "DRAFT";
  if (note.publishedAt && note.publishedAt.getTime() > now.getTime()) return "SCHEDULED";
  return "PUBLISHED";
}

/** Where clause for every public read (/blog, /blog/[slug], feed, sitemap). */
export function publicNoteWhere(now: Date): NoteWhereInput {
  return { status: "PUBLISHED", publishedAt: { lte: now } };
}

export const NOTE_FILTERS = ["all", "drafts", "scheduled", "published"] as const;
export type NoteFilter = (typeof NOTE_FILTERS)[number];

export const NOTE_FILTER_LABELS: Record<NoteFilter, string> = {
  all: "All",
  drafts: "Drafts",
  scheduled: "Scheduled",
  published: "Published",
};

export function parseNoteFilter(raw: string | string[] | undefined): NoteFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (NOTE_FILTERS as readonly string[]).includes(value ?? "")
    ? (value as NoteFilter)
    : "all";
}

/** A29 filter pills. Scheduled and Published split PUBLISHED on publishedAt. */
export function noteFilterWhere(filter: NoteFilter, now: Date): NoteWhereInput {
  switch (filter) {
    case "drafts":
      return { status: "DRAFT" };
    case "scheduled":
      return { status: "PUBLISHED", publishedAt: { gt: now } };
    case "published":
      return publicNoteWhere(now);
    default:
      return {};
  }
}

/** The slug is editable while DRAFT and locked once the note is published. */
export function isSlugLocked(note: { status: NoteStatus }): boolean {
  return note.status === "PUBLISHED";
}

export const SLUG_LOCKED_ERROR = "The slug is locked once a note is published.";

/** Server-side slug lock: a published note keeps its slug. */
export function slugChangeError(
  existing: { status: NoteStatus; slug: string },
  nextSlug: string,
): string | null {
  return isSlugLocked(existing) && existing.slug !== nextSlug ? SLUG_LOCKED_ERROR : null;
}

export type NoteIntent = "draft" | "publish";
export type NoteWhen = "now" | "schedule";

/**
 * The publishedAt a save writes.
 * - Publish: the chosen date, or now when "Publish now" or no date is given.
 * - Draft (Save draft, Unpublish): the chosen date is kept as the plan, and
 *   "Publish now" leaves the date empty.
 */
export function resolvePublishedAt(
  intent: NoteIntent,
  when: NoteWhen,
  chosen: Date | null,
  now: Date,
): Date | null {
  const date = when === "schedule" ? chosen : null;
  if (intent === "publish") return date ?? now;
  return date;
}
