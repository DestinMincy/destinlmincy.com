import assert from "node:assert/strict";
import test, { after, before, beforeEach, mock } from "node:test";

import { mockPackage } from "@/__tests__/helpers/mock-package";

/**
 * lib/storage/s3.ts against a stubbed SDK: no request leaves the process.
 * Covers what Notes images rely on: uploads are encrypted (SSE-S3) and a
 * missing object opens as null.
 */
type Input = Record<string, unknown>;
const send = mock.fn<(command: { kind: string; input: Input }) => Promise<unknown>>();

let clientsCreated = 0;
class S3Client {
  send = send;
  constructor() {
    clientsCreated += 1;
  }
}
function command(kind: string) {
  return class {
    kind = kind;
    constructor(public input: Input) {}
  };
}

mockPackage("@aws-sdk/client-s3", {
  S3Client,
  PutObjectCommand: command("put"),
  GetObjectCommand: command("get"),
  DeleteObjectCommand: command("delete"),
});
const getSignedUrl = mock.fn<
  (client: unknown, command: { input: Input }, options: { expiresIn: number }) => Promise<string>
>(async () => "https://signed.example/url");
mockPackage("@aws-sdk/s3-request-presigner", { getSignedUrl });

type S3 = typeof import("@/lib/storage/s3");
let uploadToPrivateS3: S3["uploadToPrivateS3"];
let openPrivateS3Object: S3["openPrivateS3Object"];
let getPrivateDownloadUrl: S3["getPrivateDownloadUrl"];
let isPrivateStorageConfigured: S3["isPrivateStorageConfigured"];

const ENV_KEYS = ["AWS_REGION", "S3_PRIVATE_BUCKET"] as const;
const savedEnv: Record<string, string | undefined> = {};
const KEY = "notes/0123456789abcdef0123456789abcdef.png";

before(async () => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  ({ uploadToPrivateS3, openPrivateS3Object, getPrivateDownloadUrl, isPrivateStorageConfigured } =
    await import("@/lib/storage/s3"));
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
  send.mock.resetCalls();
  send.mock.mockImplementation(async () => ({}));
});

function sdkError(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

test("uploadToPrivateS3 writes to the private bucket with SSE-S3", async () => {
  const body = Buffer.from("image-bytes");
  const result = await uploadToPrivateS3(KEY, body, "image/png");

  assert.deepEqual(result, { bucket: "unit-test-bucket", key: KEY });
  const sent = send.mock.calls[0].arguments[0];
  assert.equal(sent.kind, "put");
  assert.deepEqual(sent.input, {
    Bucket: "unit-test-bucket",
    Key: KEY,
    Body: body,
    ContentType: "image/png",
    ServerSideEncryption: "AES256",
  });
});

test("a presigned download is forced to a PDF attachment with a safe filename", async () => {
  const url = await getPrivateDownloadUrl("contracts/rel/c.pdf", 'bad"name\r\n.pdf', 300);

  assert.equal(url, "https://signed.example/url");
  const [, signed, options] = getSignedUrl.mock.calls[0].arguments;
  assert.deepEqual(signed.input, {
    Bucket: "unit-test-bucket",
    Key: "contracts/rel/c.pdf",
    ResponseContentDisposition: 'attachment; filename="bad-name-.pdf"',
    ResponseContentType: "application/pdf",
  });
  assert.deepEqual(options, { expiresIn: 300 });
});

test("openPrivateS3Object returns the stream and the stored metadata", async () => {
  const web = new ReadableStream<Uint8Array>();
  send.mock.mockImplementation(async () => ({
    Body: { transformToWebStream: () => web },
    ContentType: "image/png",
    ContentLength: 11,
    ETag: '"abc"',
  }));

  const object = await openPrivateS3Object(KEY);
  assert.deepEqual(send.mock.calls[0].arguments[0].input, {
    Bucket: "unit-test-bucket",
    Key: KEY,
  });
  assert.ok(object);
  assert.equal(object.body, web);
  assert.equal(object.contentLength, 11);
  assert.equal(object.etag, '"abc"');
});

test("openPrivateS3Object reads a missing object as null", async () => {
  for (const name of ["NoSuchKey", "AccessDenied"]) {
    send.mock.mockImplementation(async () => {
      throw sdkError(name);
    });
    assert.equal(await openPrivateS3Object(KEY), null, name);
  }
  send.mock.mockImplementation(async () => ({}));
  assert.equal(await openPrivateS3Object(KEY), null);
});

test("openPrivateS3Object rethrows other failures", async () => {
  send.mock.mockImplementation(async () => {
    throw sdkError("TimeoutError");
  });
  await assert.rejects(() => openPrivateS3Object(KEY), { name: "TimeoutError" });
});

test("one S3 client serves every call", async () => {
  await uploadToPrivateS3(KEY, Buffer.from("x"), "image/png");
  await openPrivateS3Object(KEY);
  await getPrivateDownloadUrl(KEY, "contract.pdf");
  assert.equal(clientsCreated, 1);
});

test("storage is configured only with both a region and a bucket", () => {
  assert.equal(isPrivateStorageConfigured(), true);
  process.env.S3_PRIVATE_BUCKET = "  ";
  assert.equal(isPrivateStorageConfigured(), false);
  process.env.S3_PRIVATE_BUCKET = "unit-test-bucket";
  delete process.env.AWS_REGION;
  assert.equal(isPrivateStorageConfigured(), false);
});

test("without a bucket nothing is sent", async () => {
  process.env.S3_PRIVATE_BUCKET = "";
  await assert.rejects(() => uploadToPrivateS3(KEY, Buffer.from("x"), "image/png"));
  await assert.rejects(() => openPrivateS3Object(KEY));
  assert.equal(send.mock.callCount(), 0);
});
