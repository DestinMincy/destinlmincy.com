import { NextResponse } from "next/server";

import { getAdminUser } from "@/lib/auth/require-admin";
import { isSameOriginPost, uploadNoteImage } from "@/lib/notes/image-upload";
import { NOTE_IMAGE_ERRORS, NOTE_IMAGE_MAX_BYTES } from "@/lib/notes/images";

/**
 * `POST /admin/notes/images` (multipart: `file`, `alt`). The Notes editor's
 * image upload. A route handler rather than a server action because server
 * actions cap the request body at 1 MB by default.
 *
 * `/admin` already requires a session (proxy.ts). The origin, the declared
 * size and the admin allowlist are all checked before the body is read.
 */

/** Room for the multipart boundaries and the alt text field. */
const BODY_SLACK_BYTES = 64 * 1024;

function json(status: number, body: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  // Host only: nginx forwards it, and a client-sent X-Forwarded-Host is not trusted.
  if (!isSameOriginPost(request.headers.get("origin"), request.headers.get("host"))) {
    return json(403, { error: NOTE_IMAGE_ERRORS.notAuthorized });
  }

  // Refuse an oversized body before reading it.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > NOTE_IMAGE_MAX_BYTES + BODY_SLACK_BYTES) {
    return json(413, { error: NOTE_IMAGE_ERRORS.tooLarge });
  }

  if (!(await getAdminUser())) return json(403, { error: NOTE_IMAGE_ERRORS.notAuthorized });

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json(400, { error: NOTE_IMAGE_ERRORS.noFile });
  }

  const result = await uploadNoteImage(formData);
  if (!result.ok) return json(result.status, { error: result.error });
  return json(201, { url: result.url, alt: result.alt, markdown: result.markdown });
}
