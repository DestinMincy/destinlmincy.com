import type { NoteIntent, NoteWhen } from "@/lib/notes/rules";
import { parseNoteDateTime } from "@/lib/notes/time";

/** Notes form validation (A30). Pure, so the editor and the tests share it. */

export const SUMMARY_MAX = 160;
export const TITLE_MAX = 200;
export const SLUG_MAX = 120;

/** Lowercase a-z, 0-9 and single hyphens between words. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type NoteFieldName = "title" | "slug" | "summary" | "body" | "tags" | "publishAt";

/** The raw form values, echoed back so a failed save keeps what was typed. */
export interface NoteFormValues {
  title: string;
  slug: string;
  summary: string;
  body: string;
  tags: string;
  when: NoteWhen;
  publishAt: string;
}

export const EMPTY_NOTE_FORM_VALUES: NoteFormValues = {
  title: "",
  slug: "",
  summary: "",
  body: "",
  tags: "",
  when: "now",
  publishAt: "",
};

export interface NoteInput {
  title: string;
  slug: string;
  summary: string;
  body: string;
  tags: string[];
  intent: NoteIntent;
  when: NoteWhen;
  /** The chosen publish time, when "Schedule" has one. */
  chosenAt: Date | null;
}

export type NoteFieldErrors = Partial<Record<NoteFieldName, string>>;

export interface ParsedNoteForm {
  values: NoteFormValues;
  input: NoteInput;
  errors: NoteFieldErrors;
  formError?: string;
}

/** Lowercase, hyphenated words: "Short Term_Rental" becomes "short-term-rental". */
export function toKebab(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A comma list of tags, normalised and de-duplicated in order. */
export function normaliseTags(raw: string): string[] {
  const tags: string[] = [];
  for (const part of raw.split(",")) {
    const tag = toKebab(part);
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

/** A suggested slug for a new note, from its title. */
export function slugFromTitle(title: string): string {
  return toKebab(title).slice(0, SLUG_MAX).replace(/-+$/, "");
}

export function isValidSlug(slug: string): boolean {
  return slug.length <= SLUG_MAX && SLUG_PATTERN.test(slug);
}

/** Characters as Postgres counts them for VARCHAR(160): code points. */
export function characterCount(value: string): number {
  return [...value].length;
}

/** Words in the Markdown source, for the editor's footer count. */
export function wordCount(markdown: string): number {
  return markdown.split(/\s+/).filter((word) => /[A-Za-z0-9]/.test(word)).length;
}

/** Whole minutes at about 220 words a minute, never less than one. */
export function readMinutes(words: number): number {
  return Math.max(1, Math.round(words / 220));
}

function readString(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export function parseNoteForm(formData: FormData): ParsedNoteForm {
  const title = readString(formData, "title").replace(/\s+/g, " ").trim();
  const slug = readString(formData, "slug").trim();
  const summary = readString(formData, "summary").replace(/\r\n?/g, "\n").trim();
  const body = readString(formData, "body").replace(/\r\n?/g, "\n");
  const tagsRaw = readString(formData, "tags");
  const whenRaw = readString(formData, "when");
  const publishAt = readString(formData, "publishAt").trim();
  const intentRaw = readString(formData, "intent");

  const when: NoteWhen = whenRaw === "now" ? "now" : "schedule";
  const intent: NoteIntent = intentRaw === "publish" ? "publish" : "draft";
  const errors: NoteFieldErrors = {};
  let formError: string | undefined;

  if (intentRaw !== "publish" && intentRaw !== "draft") {
    formError = "Choose Save draft or Publish.";
  }

  if (!title) {
    errors.title = "Title is required.";
  } else if (characterCount(title) > TITLE_MAX) {
    errors.title = `Title must be ${TITLE_MAX} characters or fewer.`;
  }

  if (!slug) {
    errors.slug = "Slug is required.";
  } else if (!isValidSlug(slug)) {
    errors.slug = "Use lowercase letters, numbers and single hyphens.";
  }

  if (!summary) {
    errors.summary = "Summary is required.";
  } else if (characterCount(summary) > SUMMARY_MAX) {
    errors.summary = `Summary must be ${SUMMARY_MAX} characters or fewer.`;
  }

  if (intent === "publish" && !body.trim()) {
    errors.body = "Write the note before publishing it.";
  }

  let chosenAt: Date | null = null;
  if (when === "schedule" && publishAt) {
    chosenAt = parseNoteDateTime(publishAt);
    if (!chosenAt) errors.publishAt = "Enter a date and time.";
  }

  return {
    values: { title, slug, summary, body, tags: tagsRaw, when, publishAt },
    input: {
      title,
      slug,
      summary,
      body,
      tags: normaliseTags(tagsRaw),
      intent,
      when,
      chosenAt,
    },
    errors,
    formError,
  };
}
