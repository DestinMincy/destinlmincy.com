"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAdminUser } from "@/lib/auth/require-admin";
import { renderMarkdown } from "@/lib/blog";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { NoteStatus } from "@/lib/generated/prisma/enums";
import { resolvePublishedAt, slugChangeError } from "@/lib/notes/rules";
import type { NoteFieldErrors, NoteFormValues } from "@/lib/notes/validation";
import { parseNoteForm } from "@/lib/notes/validation";

/** Notes server actions (A30, A31). Every action checks the admin first. */

const NOT_AUTHORIZED = "You are not authorized to do that.";
const SAVE_ERROR = "Something went wrong while saving. Try again.";
const SLUG_TAKEN = "Another note already uses this slug.";
const NOT_FOUND = "That note no longer exists.";

export interface NoteFormState {
  status: "idle" | "error";
  values?: NoteFormValues;
  errors: NoteFieldErrors;
  formError?: string;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** The public routes a published note shows on. */
function revalidatePublicNotes(slugs: string[]): void {
  revalidatePath("/blog");
  for (const slug of new Set(slugs)) {
    revalidatePath(`/blog/${slug}`);
  }
  revalidatePath("/blog/feed.xml");
  revalidatePath("/sitemap.xml");
}

function revalidateAdminNotes(noteId?: string): void {
  revalidatePath("/admin/notes");
  if (noteId) revalidatePath(`/admin/notes/${noteId}/edit`);
}

/**
 * Creates (noteId null) or updates a note. The submit button's `intent`
 * decides the status: "draft" saves a draft (and unpublishes a published
 * note), "publish" publishes, with publishedAt from the When field or now.
 * A published note's slug cannot change.
 */
export async function saveNoteAction(
  noteId: string | null,
  _prevState: NoteFormState,
  formData: FormData,
): Promise<NoteFormState> {
  const admin = await getAdminUser();
  if (!admin) {
    return { status: "error", errors: {}, formError: NOT_AUTHORIZED };
  }

  const { values, input, errors, formError } = parseNoteForm(formData);
  if (formError || Object.keys(errors).length > 0) {
    return { status: "error", values, errors, formError };
  }

  const now = new Date();
  const status: NoteStatus = input.intent === "publish" ? "PUBLISHED" : "DRAFT";
  const data = {
    title: input.title,
    slug: input.slug,
    summary: input.summary,
    body: input.body,
    tags: input.tags,
    status,
    publishedAt: resolvePublishedAt(input.intent, input.when, input.chosenAt, now),
  } satisfies Prisma.NoteUncheckedCreateInput;

  let savedId: string;
  let wasPublished = false;
  let previousSlug: string | null = null;

  try {
    if (noteId) {
      const existing = await prisma.note.findUnique({
        where: { id: noteId },
        select: { id: true, slug: true, status: true },
      });
      if (!existing) {
        return { status: "error", values, errors: {}, formError: NOT_FOUND };
      }

      const lockError = slugChangeError(existing, input.slug);
      if (lockError) {
        return { status: "error", values, errors: { slug: lockError } };
      }

      wasPublished = existing.status === "PUBLISHED";
      previousSlug = existing.slug;

      // The status condition closes the race where the note is published
      // elsewhere between the read above and this write.
      const result = await prisma.note.updateMany({
        where:
          existing.slug === input.slug
            ? { id: noteId }
            : { id: noteId, status: "DRAFT" },
        data,
      });
      if (result.count === 0) {
        return {
          status: "error",
          values,
          errors: {},
          formError: "This note changed while you were editing. Reload and try again.",
        };
      }
      savedId = noteId;
    } else {
      const created = await prisma.note.create({ data, select: { id: true } });
      savedId = created.id;
    }
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      return { status: "error", values, errors: { slug: SLUG_TAKEN } };
    }
    console.error("Failed to save note", error);
    return { status: "error", values, errors: {}, formError: SAVE_ERROR };
  }

  // Publish, unpublish and saves of a published note all change public pages.
  if (wasPublished || status === "PUBLISHED") {
    revalidatePublicNotes(
      previousSlug && previousSlug !== input.slug ? [previousSlug, input.slug] : [input.slug],
    );
  }
  revalidateAdminNotes(savedId);

  if (!noteId) {
    redirect(`/admin/notes/${savedId}/edit`);
  }
  return { status: "idle", errors: {} };
}

export interface DeleteNoteState {
  error?: string;
}

/** Deletes a draft. Published notes have public links: unpublish them first. */
export async function deleteNoteAction(
  noteId: string,
  _prevState: DeleteNoteState,
  _formData: FormData,
): Promise<DeleteNoteState> {
  const admin = await getAdminUser();
  if (!admin) return { error: NOT_AUTHORIZED };

  try {
    const result = await prisma.note.deleteMany({
      where: { id: noteId, status: "DRAFT" },
    });
    if (result.count === 0) {
      return { error: "Only a draft can be deleted. Unpublish this note first." };
    }
  } catch (error: unknown) {
    console.error("Failed to delete note", error);
    return { error: "Something went wrong while deleting. Try again." };
  }

  revalidateAdminNotes();
  redirect("/admin/notes");
}

export type NotePreviewResult = { ok: true; html: string } | { ok: false; error: string };

/** A31 Preview: the same renderer as /blog/[slug], admin only. */
export async function previewNoteAction(markdown: string): Promise<NotePreviewResult> {
  const admin = await getAdminUser();
  if (!admin) return { ok: false, error: NOT_AUTHORIZED };
  if (typeof markdown !== "string") return { ok: false, error: "Nothing to preview." };

  try {
    return { ok: true, html: await renderMarkdown(markdown) };
  } catch (error: unknown) {
    console.error("Failed to render note preview", error);
    return { ok: false, error: "The preview could not be rendered. Try again." };
  }
}
