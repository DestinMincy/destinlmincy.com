import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let s3Client: S3Client | undefined;

/** One client per process: it holds the connection pool and the credentials. */
function getS3Client(): S3Client {
  if (!s3Client) {
    const region = process.env.AWS_REGION;
    if (!region) throw new Error("AWS_REGION is not set");
    s3Client = new S3Client({ region });
  }
  return s3Client;
}

/**
 * Whether private storage is configured. Checked before storage is used so an
 * unconfigured environment gets a clear answer instead of an SDK error.
 */
export function isPrivateStorageConfigured(): boolean {
  return Boolean(process.env.AWS_REGION?.trim() && process.env.S3_PRIVATE_BUCKET?.trim());
}

function getPrivateBucket(): string {
  const bucket = process.env.S3_PRIVATE_BUCKET;
  if (!bucket) throw new Error("S3_PRIVATE_BUCKET is not set");
  return bucket;
}

export interface S3UploadResult {
  bucket: string;
  key: string;
}

/**
 * Uploads a Buffer to the private S3 bucket and returns the bucket and key.
 */
export async function uploadToPrivateS3(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<S3UploadResult> {
  const client = getS3Client();
  const bucket = getPrivateBucket();

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ServerSideEncryption: "AES256",
    }),
  );

  return { bucket, key };
}

/**
 * Deletes an object from the private S3 bucket. Used to remove a PDF that was
 * uploaded for a database write that then failed.
 */
export async function deleteFromPrivateS3(key: string): Promise<void> {
  const client = getS3Client();
  const bucket = getPrivateBucket();

  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

/**
 * Returns a short-lived presigned URL for downloading a private PDF. S3
 * answers it as an `application/pdf` attachment named `filename`, whatever
 * the object's stored headers say, so the browser saves it instead of
 * rendering it on the bucket's origin. Default expiry is 15 minutes.
 */
export async function getPrivateDownloadUrl(
  key: string,
  filename: string,
  expiresInSeconds = 900,
): Promise<string> {
  const client = getS3Client();
  const bucket = getPrivateBucket();

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${filename.replace(/[^\w.-]+/g, "-")}"`,
    ResponseContentType: "application/pdf",
  });
  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}

/**
 * Downloads an object from the private S3 bucket and returns it as a Buffer.
 */
export async function downloadFromPrivateS3(key: string): Promise<Buffer> {
  const client = getS3Client();
  const bucket = getPrivateBucket();

  const response = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );

  if (!response.Body) {
    throw new Error(`S3 object ${key} has no body`);
  }

  const chunks: Uint8Array[] = [];
  for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export interface PrivateS3ObjectStream {
  body: ReadableStream<Uint8Array>;
  contentLength?: number;
  etag?: string;
}

/**
 * Opens an object in the private bucket for streaming, without buffering it.
 * Returns null when the object does not exist. With `s3:GetObject` but no
 * `s3:ListBucket`, S3 answers AccessDenied for a missing key, so that reads
 * as missing too.
 */
export async function openPrivateS3Object(
  key: string,
): Promise<PrivateS3ObjectStream | null> {
  const client = getS3Client();
  const bucket = getPrivateBucket();

  try {
    const response = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    if (!response.Body) return null;
    return {
      body: response.Body.transformToWebStream() as ReadableStream<Uint8Array>,
      contentLength: response.ContentLength,
      etag: response.ETag,
    };
  } catch (error: unknown) {
    const name = (error as { name?: unknown })?.name;
    if (name === "NoSuchKey" || name === "AccessDenied") return null;
    throw error;
  }
}
