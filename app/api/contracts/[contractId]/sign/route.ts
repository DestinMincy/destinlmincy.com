import { auth, currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { resolveClientSigning } from "@/lib/contracts/signing";
import { createClientSigningView } from "@/lib/docusign/client";

/**
 * Portal "Review and sign" (P06): `GET /api/contracts/<contractId>/sign`
 * redirects the contract's designated client signer to a one-time DocuSign
 * signing view, then DocuSign returns them to /portal/contracts. Status still
 * changes only through the Connect webhook (or admin Sync status).
 *
 * Authorization is server-side: an active membership in the contract's
 * relationship plus the caller's verified email matching the signer email.
 */
function backToContracts(request: Request, notice?: string) {
  const url = new URL("/portal/contracts", request.url);
  if (notice) url.searchParams.set("signing", notice);
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ contractId: string }> },
) {
  const { contractId } = await context.params;

  const { userId } = await auth();
  if (!userId) {
    return NextResponse.redirect(
      new URL(`/sign-in?redirect_url=/portal/contracts`, request.url),
      303,
    );
  }

  const [membership, user] = await Promise.all([
    findClientMembershipByClerkUserId(userId),
    currentUser(),
  ]);
  const primary = user?.primaryEmailAddress;
  const callerEmail =
    primary?.verification?.status === "verified" ? primary.emailAddress : null;

  const resolved = await resolveClientSigning({
    contractId,
    clientRelationshipId: membership?.clientRelationshipId ?? null,
    callerEmail,
  });

  if (resolved.status === "not-found") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  if (resolved.status === "not-awaiting") return backToContracts(request);
  if (resolved.status === "not-signer") return backToContracts(request, "not-signer");

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin;
  try {
    const view = await createClientSigningView(
      resolved.envelopeId,
      new URL("/portal/contracts", appUrl).toString(),
    );
    if (view.status === "not-embeddable") return backToContracts(request, "email");
    const response = NextResponse.redirect(view.url, 303);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error: unknown) {
    // Message only: docusign-esign errors can carry the Authorization header.
    console.error(
      "Failed to create a DocuSign signing view",
      error instanceof Error ? error.message : String(error),
    );
    return backToContracts(request, "error");
  }
}
