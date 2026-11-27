import assert from "node:assert/strict";
import test, { after, before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";

/**
 * The DocuSign return URL of the portal "Review and sign" route. It must come
 * from NEXT_PUBLIC_APP_URL only: the request's own origin is whatever Host
 * header the caller sent.
 */
const createClientSigningView = mock.fn<
  (envelopeId: string, returnUrl: string) => Promise<{ status: "ok"; url: string }>
>(async () => ({ status: "ok", url: "https://docusign.example/sign" }));

neutraliseServerOnly();
mockPackage("@clerk/nextjs/server", {
  auth: async () => ({ userId: "user-1" }),
  currentUser: async () => ({
    primaryEmailAddress: {
      emailAddress: "client@example.com",
      verification: { status: "verified" },
    },
  }),
});
mock.module("@/lib/auth/client-membership", {
  namedExports: {
    findClientMembershipByClerkUserId: async () => ({ clientRelationshipId: "rel-1" }),
  },
});
mock.module("@/lib/contracts/signing", {
  namedExports: {
    resolveClientSigning: async () => ({ status: "ok", envelopeId: "env-1" }),
  },
});
mock.module("@/lib/docusign/client", { namedExports: { createClientSigningView } });

type Route = typeof import("@/app/api/contracts/[contractId]/sign/route");
let GET: Route["GET"];
const savedAppUrl = process.env.NEXT_PUBLIC_APP_URL;

function get() {
  return GET(new Request("https://attacker.example/api/contracts/c1/sign"), {
    params: Promise.resolve({ contractId: "c1" }),
  });
}

before(async () => {
  ({ GET } = await import("@/app/api/contracts/[contractId]/sign/route"));
});

after(() => {
  if (savedAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
  else process.env.NEXT_PUBLIC_APP_URL = savedAppUrl;
});

beforeEach(() => {
  createClientSigningView.mock.resetCalls();
});

test("the return URL is built from NEXT_PUBLIC_APP_URL, not the request", async () => {
  process.env.NEXT_PUBLIC_APP_URL = "https://destinlmincy.com";

  const response = await get();

  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "https://docusign.example/sign");
  assert.deepEqual(createClientSigningView.mock.calls[0]?.arguments, [
    "env-1",
    "https://destinlmincy.com/portal/contracts",
  ]);
});

test("with no app URL configured, signing is refused instead of trusting the request origin", async () => {
  for (const unset of [undefined, "", "  "]) {
    if (unset === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = unset;

    const response = await get();

    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/portal/contracts?signing=error");
  }
  assert.equal(createClientSigningView.mock.callCount(), 0);
});
