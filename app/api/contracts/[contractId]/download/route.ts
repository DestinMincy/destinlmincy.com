import { errorMessage } from "@/lib/errors";
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { getAdminUser } from "@/lib/auth/require-admin";
import {
  parseContractDocumentKind,
  resolveContractDownload,
} from "@/lib/contracts/downloads";
import { getPrivateDownloadUrl, isPrivateStorageConfigured } from "@/lib/storage/s3";

/**
 * Issues a short-lived download for a contract PDF (Unit 07/08).
 *
 * `GET /api/contracts/<contractId>/download?doc=generated|signed`
 *
 * Authorization happens here, server-side, before any URL is signed:
 *
 * - A verified admin from the allowlist may download any contract.
 * - Any other signed-in caller must hold an active membership in the
 *   contract's client relationship.
 *
 * The bucket stays private. The caller never names an object key; it is read
 * from the contract row, and the response is a redirect to a presigned URL
 * that expires in five minutes.
 */

/** Short enough that a leaked URL stops working quickly. */
const DOWNLOAD_URL_TTL_SECONDS = 300;

export async function GET(
  request: Request,
  context: { params: Promise<{ contractId: string }> },
) {
  const { contractId } = await context.params;

  const kind = parseContractDocumentKind(
    new URL(request.url).searchParams.get("doc") ?? "generated",
  );
  if (!kind) {
    return NextResponse.json(
      { error: "Unknown document type." },
      { status: 400 },
    );
  }

  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const admin = await getAdminUser();
  // Only look up a membership when the caller is not an admin: an admin's own
  // Clerk account need not be attached to the relationship.
  const membership = admin
    ? null
    : await findClientMembershipByClerkUserId(userId);

  const resolved = await resolveContractDownload({
    contractId,
    kind,
    isAdmin: admin !== null,
    clientRelationshipId: membership?.clientRelationshipId ?? null,
  });

  if (resolved.status === "not-found") {
    // Missing, forbidden, and not-yet-stored all answer the same way so the
    // endpoint cannot be used to discover which contracts exist.
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  if (!isPrivateStorageConfigured()) {
    return NextResponse.json(
      { error: "Document storage is not configured." },
      { status: 503 },
    );
  }

  let url: string;
  try {
    url = await getPrivateDownloadUrl(
      resolved.key,
      kind === "signed" ? "contract-signed.pdf" : "contract.pdf",
      DOWNLOAD_URL_TTL_SECONDS,
    );
  } catch (error: unknown) {
    // Message only: SDK errors can carry request headers.
    console.error(
      "Failed to presign a contract download",
      errorMessage(error),
    );
    return NextResponse.json(
      { error: "Could not prepare the download." },
      { status: 502 },
    );
  }

  // 302 rather than a permanent redirect: the target expires.
  const response = NextResponse.redirect(url, 302);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
