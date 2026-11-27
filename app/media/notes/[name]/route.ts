import { errorMessage } from "@/lib/errors";
import { noteImageContentType, noteImageKeyFromName } from "@/lib/notes/images";
import { isPrivateStorageConfigured, openPrivateS3Object } from "@/lib/storage/s3";

/**
 * `GET /media/notes/<name>`: a Notes image, streamed from the private bucket.
 *
 * Public, because published notes are public. The name is the only input and
 * must be a generated name (32 hex characters and an image extension), so
 * this route can only ever read keys under `notes/`; contract PDFs in the
 * same bucket are out of reach. Names are random and never reused, so the
 * response is cached as immutable.
 */

function plain(status: number, body: string) {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ name: string }> },
) {
  const { name } = await context.params;

  const key = noteImageKeyFromName(name);
  const contentType = noteImageContentType(name);
  if (!key || !contentType || !isPrivateStorageConfigured()) {
    return plain(404, "Not found");
  }

  let object: Awaited<ReturnType<typeof openPrivateS3Object>>;
  try {
    object = await openPrivateS3Object(key);
  } catch (error: unknown) {
    // Message only: SDK errors can carry request headers.
    console.error(
      "Failed to read a note image",
      errorMessage(error),
    );
    return plain(502, "Bad gateway");
  }
  if (!object) return plain(404, "Not found");

  const headers = new Headers({
    // The validated name decides the type, never the object's stored header.
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Content-Disposition": "inline",
  });
  if (object.contentLength !== undefined) {
    headers.set("Content-Length", String(object.contentLength));
  }
  if (object.etag) headers.set("ETag", object.etag);

  return new Response(object.body, { status: 200, headers });
}
