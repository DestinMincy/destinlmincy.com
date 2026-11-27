import { errorMessage } from "@/lib/errors";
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

/**
 * A same-site redirect with a relative `Location`. Behind nginx,
 * `request.url` is the address the Node server is bound to
 * (`http://localhost:3000/...`), so an absolute URL built from it would send
 * the browser to localhost. A relative location is resolved by the browser
 * against the address it actually used.
 */
function seeOther(location: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

function backToContracts(notice?: string): NextResponse {
  return seeOther(
    notice
      ? `/portal/contracts?signing=${encodeURIComponent(notice)}`
      : "/portal/contracts",
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ contractId: string }> },
) {
  const { contractId } = await context.params;

  const { userId } = await auth();
  if (!userId) {
    return seeOther("/sign-in?redirect_url=/portal/contracts");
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
  if (resolved.status === "not-awaiting") return backToContracts();
  if (resolved.status === "not-signer") return backToContracts("not-signer");

  // DocuSign sends the signer back to this URL, so it comes from
  // configuration only, never from the request's own Host header.
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!appUrl) {
    console.error("NEXT_PUBLIC_APP_URL is not set, so signing cannot start.");
    return backToContracts("error");
  }
  try {
    const view = await createClientSigningView(
      resolved.envelopeId,
      new URL("/portal/contracts", appUrl).toString(),
    );
    if (view.status === "not-embeddable") return backToContracts("email");
    const response = NextResponse.redirect(view.url, 303);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error: unknown) {
    // Message only: docusign-esign errors can carry the Authorization header.
    console.error(
      "Failed to create a DocuSign signing view",
      errorMessage(error),
    );
    return backToContracts("error");
  }
}
