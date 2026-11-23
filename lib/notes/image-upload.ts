import { randomBytes } from "node:crypto";

import { getAdminUser } from "@/lib/auth/require-admin";
import {
  altTextError,
  isNoteImageTooLarge,
  normaliseAltText,
  NOTE_IMAGE_ERRORS,
  NOTE_IMAGE_KEY_PREFIX,
  NOTE_IMAGE_TYPES,
  noteImageMarkdown,
  noteImageName,
  noteImageUrl,
  sniffNoteImageType,
} from "@/lib/notes/images";
import { uploadToPrivateS3 } from "@/lib/storage/s3";

/**
 * Notes image upload (Unit 17). Admin only, checked here on the server
 * before anything else. The type comes from the file's bytes, the key is
 * random under `notes/`, and the object is stored encrypted (SSE-S3) in the
 * private bucket, the same as contract PDFs.
 */

export type NoteImageUploadResult =
  | { ok: true; url: string; alt: string; markdown: string }
  | { ok: false; status: number; error: string };

function fail(status: number, error: string): NoteImageUploadResult {
  return { ok: false, status, error };
}

export function isNoteImageStorageConfigured(): boolean {
  return Boolean(process.env.AWS_REGION?.trim() && process.env.S3_PRIVATE_BUCKET?.trim());
}

/**
 * True when a POST's Origin header names the host it was sent to. Session
 * cookies make this route callable from a browser, so a cross-site page
 * must not be able to post to it.
 */
export function isSameOriginPost(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export async function uploadNoteImage(formData: FormData): Promise<NoteImageUploadResult> {
  const admin = await getAdminUser();
  if (!admin) return fail(403, NOTE_IMAGE_ERRORS.notAuthorized);

  if (!isNoteImageStorageConfigured()) return fail(503, NOTE_IMAGE_ERRORS.notConfigured);

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return fail(400, NOTE_IMAGE_ERRORS.noFile);
  if (isNoteImageTooLarge(file.size)) return fail(413, NOTE_IMAGE_ERRORS.tooLarge);

  const altRaw = formData.get("alt");
  const alt = normaliseAltText(typeof altRaw === "string" ? altRaw : "");
  const altError = altTextError(alt);
  if (altError) return fail(400, altError);

  const bytes = Buffer.from(await file.arrayBuffer());
  // Checked again on the bytes actually read, not only the declared size.
  if (isNoteImageTooLarge(bytes.length)) return fail(413, NOTE_IMAGE_ERRORS.tooLarge);

  const type = sniffNoteImageType(bytes);
  if (!type) return fail(415, NOTE_IMAGE_ERRORS.wrongType);

  const name = noteImageName(type, randomBytes(16).toString("hex"));

  try {
    await uploadToPrivateS3(
      `${NOTE_IMAGE_KEY_PREFIX}${name}`,
      bytes,
      NOTE_IMAGE_TYPES[type].contentType,
    );
  } catch (error: unknown) {
    // Message only: SDK errors can carry request headers.
    console.error(
      "Failed to upload a note image",
      error instanceof Error ? error.message : String(error),
    );
    return fail(502, NOTE_IMAGE_ERRORS.uploadFailed);
  }

  const url = noteImageUrl(name);
  return { ok: true, url, alt, markdown: noteImageMarkdown(alt, url) };
}
