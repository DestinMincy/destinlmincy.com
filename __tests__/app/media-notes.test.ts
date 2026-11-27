import assert from "node:assert/strict";
import test, { after, before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";

/**
 * The public image route with S3 stubbed. The point of most of these tests
 * is what never reaches S3: any name that is not a generated image name.
 */
interface Opened {
  body: ReadableStream<Uint8Array>;
  contentLength?: number;
  etag?: string;
}

const openPrivateS3Object = mock.fn<(key: string) => Promise<Opened | null>>();
const getAdminUser = mock.fn<() => Promise<null>>(async () => null);

neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser });
const isPrivateStorageConfigured = () =>
  Boolean(process.env.AWS_REGION?.trim() && process.env.S3_PRIVATE_BUCKET?.trim());
mock.module("@/lib/storage/s3", {
  namedExports: { openPrivateS3Object, isPrivateStorageConfigured, uploadToPrivateS3: mock.fn() },
});

type Route = typeof import("@/app/media/notes/[name]/route");
let GET: Route["GET"];

const HEX = "0123456789abcdef0123456789abcdef";
const BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const ENV_KEYS = ["AWS_REGION", "S3_PRIVATE_BUCKET"] as const;
const savedEnv: Record<string, string | undefined> = {};

function stream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

function get(name: string) {
  return GET(new Request(`https://destinlmincy.com/media/notes/${encodeURIComponent(name)}`), {
    params: Promise.resolve({ name }),
  });
}

before(async () => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  ({ GET } = await import("@/app/media/notes/[name]/route"));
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
  openPrivateS3Object.mock.resetCalls();
  openPrivateS3Object.mock.mockImplementation(async () => ({
    body: stream(BYTES),
    contentLength: BYTES.length,
    etag: '"abc123"',
  }));
});

test("a stored image streams with its type and long immutable caching", async () => {
  const response = await get(`${HEX}.png`);

  assert.equal(response.status, 200);
  assert.deepEqual(openPrivateS3Object.mock.calls[0].arguments, [`notes/${HEX}.png`]);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.equal(response.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("content-length"), String(BYTES.length));
  assert.equal(response.headers.get("etag"), '"abc123"');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), BYTES);
});

test("the content type comes from the validated name, never from the stored object", async () => {
  openPrivateS3Object.mock.mockImplementation(async () => ({ body: stream(BYTES) }));
  const response = await get(`${HEX}.webp`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/webp");
});

test("names outside the generated shape never reach S3", async () => {
  const names = [
    "x.png",
    `${HEX}.svg`,
    `${HEX}.pdf`,
    `${HEX}`,
    `../contracts/rel-1/${HEX}.pdf`,
    `..%2Fcontracts%2F${HEX}.png`,
    "contracts/rel-1/contract.pdf",
    `notes/${HEX}.png`,
    `${HEX.toUpperCase()}.png`,
    `${HEX}.png/..`,
  ];
  for (const name of names) {
    const response = await get(name);
    assert.equal(response.status, 404, name);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal(openPrivateS3Object.mock.callCount(), 0);
});

test("a missing object answers 404 and is not cached", async () => {
  openPrivateS3Object.mock.mockImplementation(async () => null);
  const response = await get(`${HEX}.jpg`);
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("with no bucket configured the route answers 404 without touching S3", async () => {
  process.env.S3_PRIVATE_BUCKET = "";
  const response = await get(`${HEX}.png`);
  assert.equal(response.status, 404);
  assert.equal(openPrivateS3Object.mock.callCount(), 0);
});

test("an S3 failure answers 502, uncached, without the SDK error", async () => {
  openPrivateS3Object.mock.mockImplementation(async () => {
    throw new Error("socket hang up");
  });
  const logged = mock.method(console, "error", () => {});
  try {
    const response = await get(`${HEX}.png`);
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), "Bad gateway");
  } finally {
    logged.mock.restore();
  }
});
