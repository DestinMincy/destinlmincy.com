import assert from "node:assert/strict";
import test, { after, before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { NOTE_IMAGE_ERRORS, NOTE_IMAGE_MAX_BYTES } from "@/lib/notes/images";

/**
 * The upload path with its two outbound edges stubbed: the admin check and
 * the S3 upload. Nothing here reaches AWS.
 */
const getAdminUser = mock.fn<() => Promise<{ id: string } | null>>();
const uploadToPrivateS3 = mock.fn<
  (key: string, body: Buffer, contentType: string) => Promise<unknown>
>();

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
mock.module("@/lib/storage/s3", {
  namedExports: {
    uploadToPrivateS3,
    isPrivateStorageConfigured: () =>
      Boolean(process.env.AWS_REGION?.trim() && process.env.S3_PRIVATE_BUCKET?.trim()),
  },
});

type Upload = typeof import("@/lib/notes/image-upload");
type Route = typeof import("@/app/admin/notes/images/route");
let uploadNoteImage: Upload["uploadNoteImage"];
let isSameOriginPost: Upload["isSameOriginPost"];
let POST: Route["POST"];

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG = Buffer.from([...PNG_HEAD, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

const ENV_KEYS = ["AWS_REGION", "S3_PRIVATE_BUCKET"] as const;
const savedEnv: Record<string, string | undefined> = {};

function form(file: { bytes: Buffer; name: string; type: string } | null, alt?: string): FormData {
  const fd = new FormData();
  if (file) {
    fd.set("file", new File([new Uint8Array(file.bytes)], file.name, { type: file.type }));
  }
  if (alt !== undefined) fd.set("alt", alt);
  return fd;
}

const png = { bytes: PNG, name: "calendar.png", type: "image/png" };

before(async () => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  ({ uploadNoteImage, isSameOriginPost } = await import("@/lib/notes/image-upload"));
  ({ POST } = await import("@/app/admin/notes/images/route"));
});

after(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

beforeEach(() => {
  process.env.AWS_REGION = "us-east-1";
  process.env.S3_PRIVATE_BUCKET = "unit-test-bucket";
  getAdminUser.mock.resetCalls();
  getAdminUser.mock.mockImplementation(async () => ({ id: "admin-1" }));
  uploadToPrivateS3.mock.resetCalls();
  uploadToPrivateS3.mock.mockImplementation(async (key: string) => ({
    bucket: "unit-test-bucket",
    key,
  }));
});

test("a non-admin is refused before anything is read or stored", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const result = await uploadNoteImage(form(png, "A calendar"));
  assert.deepEqual(result, { ok: false, status: 403, error: NOTE_IMAGE_ERRORS.notAuthorized });
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
});

test("the admin check runs even when storage is not configured", async () => {
  delete process.env.S3_PRIVATE_BUCKET;
  getAdminUser.mock.mockImplementation(async () => null);
  const result = await uploadNoteImage(form(png, "A calendar"));
  assert.equal(result.ok, false);
  assert.equal(result.ok === false && result.status, 403);
});

test("with no bucket configured the upload reports it and stores nothing", async () => {
  for (const unset of ["S3_PRIVATE_BUCKET", "AWS_REGION"] as const) {
    process.env.AWS_REGION = "us-east-1";
    process.env.S3_PRIVATE_BUCKET = "unit-test-bucket";
    process.env[unset] = unset === "S3_PRIVATE_BUCKET" ? "" : "  ";
    const result = await uploadNoteImage(form(png, "A calendar"));
    assert.deepEqual(result, { ok: false, status: 503, error: NOTE_IMAGE_ERRORS.notConfigured });
  }
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
});

test("a PNG is stored under notes/ with a random name and the sniffed type", async () => {
  const result = await uploadNoteImage(form(png, "  A kitchen\ncalendar "));
  assert.ok(result.ok);

  assert.equal(uploadToPrivateS3.mock.callCount(), 1);
  const [key, body, contentType] = uploadToPrivateS3.mock.calls[0].arguments;
  assert.match(key, /^notes\/[a-f0-9]{32}\.png$/);
  assert.deepEqual(body, PNG);
  assert.equal(contentType, "image/png");

  const name = key.slice("notes/".length);
  assert.equal(result.url, `/media/notes/${name}`);
  assert.equal(result.alt, "A kitchen calendar");
  assert.equal(result.markdown, `![A kitchen calendar](/media/notes/${name})`);
});

test("two uploads of the same file get different keys", async () => {
  await uploadNoteImage(form(png, "One"));
  await uploadNoteImage(form(png, "Two"));
  const keys = uploadToPrivateS3.mock.calls.map((call) => call.arguments[0]);
  assert.notEqual(keys[0], keys[1]);
});

test("the type comes from the bytes, not the name or the declared type", async () => {
  // A JPEG that claims to be a PNG is stored as a JPEG.
  const result = await uploadNoteImage(
    form({ bytes: JPEG, name: "photo.png", type: "image/png" }, "A photo"),
  );
  assert.ok(result.ok);
  const [key, , contentType] = uploadToPrivateS3.mock.calls[0].arguments;
  assert.match(key, /^notes\/[a-f0-9]{32}\.jpg$/);
  assert.equal(contentType, "image/jpeg");
});

test("SVG is rejected, including one dressed up as a PNG", async () => {
  for (const file of [
    { bytes: SVG, name: "logo.svg", type: "image/svg+xml" },
    { bytes: SVG, name: "logo.png", type: "image/png" },
  ]) {
    const result = await uploadNoteImage(form(file, "A logo"));
    assert.deepEqual(result, { ok: false, status: 415, error: NOTE_IMAGE_ERRORS.wrongType });
  }
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
});

test("a file over 5 MB is rejected and one at the limit is stored", async () => {
  const atLimit = Buffer.alloc(NOTE_IMAGE_MAX_BYTES);
  Buffer.from(PNG_HEAD).copy(atLimit);
  const over = Buffer.alloc(NOTE_IMAGE_MAX_BYTES + 1);
  Buffer.from(PNG_HEAD).copy(over);

  const tooLarge = await uploadNoteImage(
    form({ bytes: over, name: "big.png", type: "image/png" }, "Big"),
  );
  assert.deepEqual(tooLarge, { ok: false, status: 413, error: NOTE_IMAGE_ERRORS.tooLarge });
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);

  const ok = await uploadNoteImage(
    form({ bytes: atLimit, name: "big.png", type: "image/png" }, "Big"),
  );
  assert.ok(ok.ok);
  assert.equal(uploadToPrivateS3.mock.callCount(), 1);
});

test("a missing or empty file and missing alt text are rejected", async () => {
  assert.deepEqual(await uploadNoteImage(form(null, "Alt")), {
    ok: false,
    status: 400,
    error: NOTE_IMAGE_ERRORS.noFile,
  });
  assert.deepEqual(
    await uploadNoteImage(form({ bytes: Buffer.alloc(0), name: "e.png", type: "image/png" }, "Alt")),
    { ok: false, status: 400, error: NOTE_IMAGE_ERRORS.noFile },
  );
  for (const alt of [undefined, "", "   "]) {
    assert.deepEqual(await uploadNoteImage(form(png, alt)), {
      ok: false,
      status: 400,
      error: NOTE_IMAGE_ERRORS.altRequired,
    });
  }
  assert.deepEqual(await uploadNoteImage(form(png, "a".repeat(301))), {
    ok: false,
    status: 400,
    error: NOTE_IMAGE_ERRORS.altTooLong,
  });
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
});

test("an S3 failure is reported without leaking the SDK error", async () => {
  uploadToPrivateS3.mock.mockImplementation(async () => {
    throw new Error("AccessDenied: secret detail");
  });
  const logged = mock.method(console, "error", () => {});
  try {
    const result = await uploadNoteImage(form(png, "A calendar"));
    assert.deepEqual(result, { ok: false, status: 502, error: NOTE_IMAGE_ERRORS.uploadFailed });
  } finally {
    logged.mock.restore();
  }
});

test("isSameOriginPost compares the Origin host with the request host", () => {
  assert.equal(isSameOriginPost("https://destinlmincy.com", "destinlmincy.com"), true);
  assert.equal(isSameOriginPost("http://localhost:3000", "localhost:3000"), true);
  assert.equal(isSameOriginPost("https://evil.example", "destinlmincy.com"), false);
  assert.equal(isSameOriginPost("https://destinlmincy.com.evil.example", "destinlmincy.com"), false);
  assert.equal(isSameOriginPost(null, "destinlmincy.com"), false);
  assert.equal(isSameOriginPost("null", "destinlmincy.com"), false);
  assert.equal(isSameOriginPost("https://destinlmincy.com", null), false);
});

const ENDPOINT = "https://destinlmincy.com/admin/notes/images";

function post(body: FormData, headers: Record<string, string> = {}): Request {
  return new Request(ENDPOINT, {
    method: "POST",
    body,
    headers: { origin: "https://destinlmincy.com", host: "destinlmincy.com", ...headers },
  });
}

test("POST /admin/notes/images stores the image and answers 201 with the Markdown", async () => {
  const response = await POST(post(form(png, "A calendar")));
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const json = (await response.json()) as { url: string; markdown: string };
  assert.match(json.url, /^\/media\/notes\/[a-f0-9]{32}\.png$/);
  assert.equal(json.markdown, `![A calendar](${json.url})`);
});

test("POST /admin/notes/images refuses a cross-site or origin-less request", async () => {
  for (const headers of [{ origin: "https://evil.example" }, { origin: "" }]) {
    const response = await POST(post(form(png, "A calendar"), headers));
    assert.equal(response.status, 403);
  }
  assert.equal(getAdminUser.mock.callCount(), 0);
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
});

test("POST /admin/notes/images refuses a non-admin with 403", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const response = await POST(post(form(png, "A calendar")));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: NOTE_IMAGE_ERRORS.notAuthorized });
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
});

test("POST /admin/notes/images refuses an oversized body from its declared length", async () => {
  const response = await POST(
    post(form(png, "A calendar"), { "content-length": String(NOTE_IMAGE_MAX_BYTES + 70_000) }),
  );
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: NOTE_IMAGE_ERRORS.tooLarge });
  assert.equal(getAdminUser.mock.callCount(), 0);
});

test("POST /admin/notes/images answers 503 with the clear message when storage is off", async () => {
  process.env.S3_PRIVATE_BUCKET = "";
  const response = await POST(post(form(png, "A calendar")));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: NOTE_IMAGE_ERRORS.notConfigured });
});

test("POST /admin/notes/images ignores a client-sent X-Forwarded-Host", async () => {
  const response = await POST(
    post(form(png, "A calendar"), {
      origin: "https://evil.example",
      "x-forwarded-host": "evil.example",
    }),
  );
  assert.equal(response.status, 403);
  assert.equal(getAdminUser.mock.callCount(), 0);
  assert.equal(uploadToPrivateS3.mock.callCount(), 0);
});

test("POST /admin/notes/images refuses a non-admin before reading the body", async () => {
  getAdminUser.mock.mockImplementation(async () => null);
  const request = post(form(png, "A calendar"));
  const response = await POST(request);
  assert.equal(response.status, 403);
  assert.equal(request.bodyUsed, false);
});
