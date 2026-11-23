import assert from "node:assert/strict";
import test from "node:test";

import {
  altTextError,
  insertImageMarkdown,
  isNoteImageTooLarge,
  normaliseAltText,
  NOTE_IMAGE_ALT_MAX,
  NOTE_IMAGE_ERRORS,
  NOTE_IMAGE_MAX_BYTES,
  noteImageContentType,
  noteImageKeyFromName,
  noteImageMarkdown,
  noteImageName,
  noteImageUrl,
  sniffNoteImageType,
} from "@/lib/notes/images";

const HEX = "0123456789abcdef0123456789abcdef";

function bytes(...parts: (number[] | string)[]): Uint8Array {
  const out: number[] = [];
  for (const part of parts) {
    if (typeof part === "string") out.push(...Buffer.from(part, "latin1"));
    else out.push(...part);
  }
  return Uint8Array.from(out);
}

const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "....IHDR");
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], "JFIF");
const WEBP = bytes("RIFF", [0x24, 0, 0, 0], "WEBPVP8 ");
const AVIF = bytes([0, 0, 0, 0x1c], "ftypavif", [0, 0, 0, 0], "avifmif1miaf");
const AVIF_COMPATIBLE = bytes([0, 0, 0, 0x18], "ftypmif1", [0, 0, 0, 0], "mif1avif");

test("sniffNoteImageType reads PNG, JPEG, WebP and AVIF from the leading bytes", () => {
  assert.equal(sniffNoteImageType(PNG), "png");
  assert.equal(sniffNoteImageType(JPEG), "jpeg");
  assert.equal(sniffNoteImageType(WEBP), "webp");
  assert.equal(sniffNoteImageType(AVIF), "avif");
  assert.equal(sniffNoteImageType(AVIF_COMPATIBLE), "avif");
});

test("sniffNoteImageType rejects SVG, GIF, HTML, other containers and short input", () => {
  const rejected: Uint8Array[] = [
    bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    bytes('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>'),
    bytes("GIF89a", [1, 0, 1, 0]),
    bytes("<!doctype html><script>alert(1)</script>"),
    bytes("%PDF-1.7"),
    // RIFF that is not WebP (a WAV file).
    bytes("RIFF", [0x24, 0, 0, 0], "WAVEfmt "),
    // ISO BMFF that is not AVIF (an MP4 and a HEIC).
    bytes([0, 0, 0, 0x18], "ftypisom", [0, 0, 0, 0], "isommp41"),
    bytes([0, 0, 0, 0x18], "ftypheic", [0, 0, 0, 0], "mif1heic"),
    // "avif" only beyond the ftyp box does not count.
    bytes([0, 0, 0, 0x10], "ftypisom", [0, 0, 0, 0], "avif"),
    bytes([0x89, 0x50, 0x4e]),
    bytes([0xff, 0xd8]),
    new Uint8Array(0),
  ];
  for (const input of rejected) {
    assert.equal(sniffNoteImageType(input), null, Buffer.from(input).toString("latin1"));
  }
});

test("the size limit is 5 MB, inclusive", () => {
  assert.equal(NOTE_IMAGE_MAX_BYTES, 5 * 1024 * 1024);
  assert.equal(isNoteImageTooLarge(NOTE_IMAGE_MAX_BYTES), false);
  assert.equal(isNoteImageTooLarge(NOTE_IMAGE_MAX_BYTES + 1), true);
});

test("noteImageName builds a name per type and refuses a bad random part", () => {
  assert.equal(noteImageName("png", HEX), `${HEX}.png`);
  assert.equal(noteImageName("jpeg", HEX), `${HEX}.jpg`);
  assert.equal(noteImageName("webp", HEX), `${HEX}.webp`);
  assert.equal(noteImageName("avif", HEX), `${HEX}.avif`);
  assert.throws(() => noteImageName("png", "../contracts/x"));
  assert.throws(() => noteImageName("png", HEX.toUpperCase()));
});

test("noteImageKeyFromName only ever returns a key under notes/", () => {
  assert.equal(noteImageKeyFromName(`${HEX}.png`), `notes/${HEX}.png`);
  assert.equal(noteImageKeyFromName(`${HEX}.jpg`), `notes/${HEX}.jpg`);

  const rejected = [
    "",
    "x.png",
    `${HEX}`,
    `${HEX}.svg`,
    `${HEX}.pdf`,
    `${HEX}.PNG`,
    `${HEX.toUpperCase()}.png`,
    `${HEX}.png/`,
    `${HEX}.png\n`,
    ` ${HEX}.png`,
    `../${HEX}.png`,
    `..%2F${HEX}.png`,
    `../contracts/rel-1/${HEX}.pdf`,
    `contracts/rel-1/file.pdf`,
    `notes/${HEX}.png`,
    `${HEX}.png?x=1`,
    `${HEX}.png.pdf`,
    `${HEX}a.png`,
  ];
  for (const name of rejected) {
    assert.equal(noteImageKeyFromName(name), null, JSON.stringify(name));
    assert.equal(noteImageContentType(name), null, JSON.stringify(name));
  }
});

test("noteImageContentType follows the extension", () => {
  assert.equal(noteImageContentType(`${HEX}.png`), "image/png");
  assert.equal(noteImageContentType(`${HEX}.jpg`), "image/jpeg");
  assert.equal(noteImageContentType(`${HEX}.webp`), "image/webp");
  assert.equal(noteImageContentType(`${HEX}.avif`), "image/avif");
});

test("alt text is required, one line and capped", () => {
  assert.equal(normaliseAltText("  A  kitchen\n calendar "), "A kitchen calendar");
  assert.equal(altTextError(""), NOTE_IMAGE_ERRORS.altRequired);
  assert.equal(altTextError("A kitchen calendar"), null);
  assert.equal(altTextError("a".repeat(NOTE_IMAGE_ALT_MAX)), null);
  assert.equal(altTextError("a".repeat(NOTE_IMAGE_ALT_MAX + 1)), NOTE_IMAGE_ERRORS.altTooLong);
});

test("noteImageMarkdown escapes brackets in the alt text", () => {
  const url = noteImageUrl(`${HEX}.png`);
  assert.equal(url, `/media/notes/${HEX}.png`);
  assert.equal(noteImageMarkdown("A calendar", url), `![A calendar](${url})`);
  assert.equal(
    noteImageMarkdown("A [draft] calendar \\ view", url),
    `![A \\[draft\\] calendar \\\\ view](${url})`,
  );
});

test("insertImageMarkdown puts the image on its own paragraph at the cursor", () => {
  const md = "![a](/media/notes/x.png)";
  assert.deepEqual(insertImageMarkdown("", 0, 0, md), { value: md, cursor: md.length });
  assert.deepEqual(insertImageMarkdown("One.", 4, 4, md), {
    value: `One.\n\n${md}`,
    cursor: 6 + md.length,
  });
  assert.deepEqual(insertImageMarkdown("One.\n\nTwo.", 6, 6, md), {
    value: `One.\n\n${md}\n\nTwo.`,
    cursor: 6 + md.length,
  });
  // A selection is replaced.
  assert.deepEqual(insertImageMarkdown("One. XX Two.", 5, 7, md), {
    value: `One. \n\n${md}\n\n Two.`,
    cursor: 7 + md.length,
  });
});
