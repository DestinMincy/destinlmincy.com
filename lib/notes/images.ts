/**
 * Notes image rules (Unit 17, image uploads). Pure: the editor, the upload
 * handler, the public media route and the tests share it.
 *
 * Images live in the private bucket under `notes/` with random names and are
 * served by the app at /media/notes/<name>. The name is the only thing a
 * caller can choose, and it must match NAME_PATTERN, so the media route can
 * never read a key outside `notes/` (contract PDFs share the bucket).
 */

export const NOTE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const NOTE_IMAGE_ALT_MAX = 300;
export const NOTE_IMAGE_KEY_PREFIX = "notes/";
export const NOTE_IMAGE_URL_PREFIX = "/media/notes/";

export type NoteImageType = "png" | "jpeg" | "webp" | "avif";

export const NOTE_IMAGE_TYPES: Record<NoteImageType, { contentType: string; extension: string }> = {
  png: { contentType: "image/png", extension: "png" },
  jpeg: { contentType: "image/jpeg", extension: "jpg" },
  webp: { contentType: "image/webp", extension: "webp" },
  avif: { contentType: "image/avif", extension: "avif" },
};

/** The file picker's accept list. The server decides from the bytes. */
export const NOTE_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/avif";

export const NOTE_IMAGE_ERRORS = {
  notAuthorized: "You are not authorized to do that.",
  noFile: "Choose an image file.",
  tooLarge: "The image must be 5 MB or smaller.",
  wrongType: "Use a PNG, JPEG, WebP or AVIF image.",
  altRequired: "Alt text is required.",
  altTooLong: `Alt text must be ${NOTE_IMAGE_ALT_MAX} characters or fewer.`,
  notConfigured:
    "Image storage is not configured. Set AWS_REGION and S3_PRIVATE_BUCKET, then upload again.",
  uploadFailed: "The image could not be uploaded. Try again.",
} as const;

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, end));
}

/** ISO BMFF `ftyp` box whose major or compatible brands name AVIF. */
function isAvif(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || ascii(bytes, 4, 8) !== "ftyp") return false;
  const boxSize = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  const end = Math.min(boxSize, bytes.length);
  if (end < 16) return false;
  // Major brand at 8, minor version at 12, compatible brands from 16.
  const brands = [ascii(bytes, 8, 12)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(bytes, at, at + 4));
  return brands.includes("avif") || brands.includes("avis");
}

/**
 * The image type from the file's leading bytes, or null. The file name and
 * the browser's declared type are never trusted. SVG (which can carry
 * script), GIF, HTML and everything else return null.
 */
export function sniffNoteImageType(bytes: Uint8Array): NoteImageType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  if (isAvif(bytes)) return "avif";
  return null;
}

export function isNoteImageTooLarge(byteLength: number): boolean {
  return byteLength > NOTE_IMAGE_MAX_BYTES;
}

/** 32 lowercase hex characters and one of the four extensions. Nothing else. */
const NAME_PATTERN = /^[a-f0-9]{32}\.(png|jpg|webp|avif)$/;

/** The file name for a new image. `randomHex` must be 32 lowercase hex characters. */
export function noteImageName(type: NoteImageType, randomHex: string): string {
  const name = `${randomHex}.${NOTE_IMAGE_TYPES[type].extension}`;
  if (!NAME_PATTERN.test(name)) throw new Error("Invalid note image name");
  return name;
}

/**
 * The S3 key for a name from the URL, or null. Untrusted input: anything
 * that is not exactly a generated name (slashes, dots, encoded traversal,
 * other prefixes, other extensions) is rejected, so the result always
 * starts with `notes/`.
 */
export function noteImageKeyFromName(name: string): string | null {
  return NAME_PATTERN.test(name) ? `${NOTE_IMAGE_KEY_PREFIX}${name}` : null;
}

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = Object.fromEntries(
  Object.values(NOTE_IMAGE_TYPES).map((type) => [type.extension, type.contentType]),
);

/** The response content type for a name, from its extension. */
export function noteImageContentType(name: string): string | null {
  const extension = NAME_PATTERN.exec(name)?.[1];
  return extension ? CONTENT_TYPE_BY_EXTENSION[extension] : null;
}

export function noteImageUrl(name: string): string {
  return `${NOTE_IMAGE_URL_PREFIX}${name}`;
}

/** Alt text on one line, trimmed. */
export function normaliseAltText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export function altTextError(alt: string): string | null {
  if (!alt) return NOTE_IMAGE_ERRORS.altRequired;
  if ([...alt].length > NOTE_IMAGE_ALT_MAX) return NOTE_IMAGE_ERRORS.altTooLong;
  return null;
}

/** `![alt](url)` with the characters that would end the alt text escaped. */
export function noteImageMarkdown(alt: string, url: string): string {
  const safeAlt = alt.replace(/[\\[\]]/g, (char) => `\\${char}`);
  return `![${safeAlt}](${url})`;
}

/**
 * Puts an image on its own paragraph at the cursor (replacing any
 * selection). Returns the new text and where the cursor lands.
 */
export function insertImageMarkdown(
  value: string,
  start: number,
  end: number,
  markdown: string,
): { value: string; cursor: number } {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const trail = after === "" || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  const inserted = lead + markdown + trail;
  return { value: before + inserted + after, cursor: before.length + lead.length + markdown.length };
}
