import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import {
  mockPackage,
  neutraliseServerOnly,
} from "@/__tests__/helpers/mock-package";

class RedirectError extends Error {
  constructor(readonly destination: string) {
    super(`NEXT_REDIRECT:${destination}`);
  }
}

type Membership = {
  clientUserId: string;
  clientRelationshipId: string;
  clientRelationshipName: string;
} | null;

type Overview = Awaited<
  ReturnType<typeof import("@/lib/portal/queries").getPortalOverview>
>;

const auth = mock.fn(async () => ({ userId: null as string | null }));
const redirect = mock.fn((destination: string): never => {
  throw new RedirectError(destination);
});
const findClientMembershipByClerkUserId =
  mock.fn<(clerkUserId: string) => Promise<Membership>>();
const getAdminUser = mock.fn(async () => null as { id: string } | null);

const currentUser = mock.fn(async () => ({
  firstName: "Sam",
  lastName: "Ridley",
  primaryEmailAddress: { emailAddress: "sam@example.test" },
}));

const EMPTY_OVERVIEW: Overview = {
  projects: [],
  gates: [],
  approvals: [],
  completedContracts: [],
};

const d = (iso: string) => new Date(`${iso}T15:00:00Z`);

/** One project with a milestone up for review, plus paid, attached and pending gates. */
function busyOverview(): Overview {
  return {
    projects: [
      {
        id: "proj-1",
        name: "Order system",
        status: "IN_PROGRESS",
        targetDate: d("2026-12-06"),
        siteType: "WEB_APPLICATION",
        milestones: [
          {
            id: "ms-1",
            number: 1,
            title: "Discovery",
            status: "APPROVED",
            approvalRequired: true,
            targetDate: d("2026-10-02"),
            updatedAt: d("2026-10-02"),
            readyForReviewAt: null,
            approvedAt: d("2026-10-02"),
          },
          {
            id: "ms-2",
            // Not its position: milestone 2 was deleted, and numbers are never reused.
            number: 3,
            title: "Order dashboard",
            status: "READY_FOR_REVIEW",
            approvalRequired: true,
            targetDate: d("2026-11-20"),
            updatedAt: d("2026-11-15"),
            readyForReviewAt: d("2026-11-13"),
            approvedAt: null,
          },
        ],
      },
    ],
    gates: [
      {
        id: "gate-paid",
        label: "Deposit",
        status: "PAID",
        amount: "3600",
        currency: "USD",
        dueDate: d("2026-10-04"),
        createdAt: d("2026-09-28"),
        paidAt: d("2026-10-04"),
        payUrl: null,
      },
      {
        id: "gate-due",
        label: "Milestone 2",
        status: "ATTACHED",
        amount: "2400",
        currency: "USD",
        dueDate: d("2026-11-22"),
        createdAt: d("2026-11-08"),
        paidAt: null,
        payUrl: "https://invoice.stripe.com/i/test_m2",
      },
      {
        id: "gate-pending",
        label: "Launch",
        status: "PENDING",
        amount: "2000",
        currency: "USD",
        dueDate: null,
        createdAt: d("2026-09-28"),
        paidAt: null,
        payUrl: null,
      },
    ],
    approvals: [
      {
        id: "ap-1",
        milestoneTitle: "Discovery",
        actorClerkUserId: "user_abc",
        actorName: "Sam Ridley",
        createdAt: d("2026-10-02"),
      },
    ],
    completedContracts: [],
  };
}

const getPortalOverview = mock.fn(async (_id: string): Promise<Overview> => EMPTY_OVERVIEW);
const countPortalPaymentsDue = mock.fn(async () => 0);

neutraliseServerOnly();
mockPackage("@clerk/nextjs/server", { auth, currentUser });
mockPackage("next/navigation", { redirect, usePathname: () => "/portal" });
// The portal layout imports SignOutButton from Clerk's client entry, and
// wraps the portal in Clerk's provider (loaded only in signed-in areas).
mockPackage("@clerk/nextjs", {
  SignOutButton: ({ children }: { children?: unknown }) => children ?? null,
  ClerkProvider: ({ children }: { children?: unknown }) => children ?? null,
});
// Node cannot load stylesheets; the pages import theirs for Next to bundle.
mock.module("@/app/styles/portal-a.css", { namedExports: {} });
mock.module("@/lib/auth/client-membership", {
  namedExports: { findClientMembershipByClerkUserId },
});
mock.module("@/lib/auth/require-admin", {
  namedExports: { getAdminUser },
});
mock.module("@/lib/portal/queries", {
  namedExports: {
    getPortalOverview,
    countPortalPaymentsDue,
  },
});

type PortalPageModule = typeof import("@/app/portal/page");
type PortalLayoutModule = typeof import("@/app/portal/layout");

let PortalPage: PortalPageModule["default"];
let PortalLayout: PortalLayoutModule["default"];
let renderToStaticMarkup: (element: unknown) => string;

const MEMBER: NonNullable<Membership> = {
  clientUserId: "cu-1",
  clientRelationshipId: "rel-1",
  clientRelationshipName: "Acme Co",
};

before(async () => {
  ({ default: PortalPage } = await import("@/app/portal/page"));
  ({ default: PortalLayout } = await import("@/app/portal/layout"));
  ({ renderToStaticMarkup } = (await import(
    "react-dom/server"
  )) as unknown as { renderToStaticMarkup: (element: unknown) => string });
});

beforeEach(() => {
  for (const fn of [
    auth,
    redirect,
    findClientMembershipByClerkUserId,
    getAdminUser,
    getPortalOverview,
    countPortalPaymentsDue,
  ]) {
    fn.mock.resetCalls();
  }
  auth.mock.mockImplementation(async () => ({ userId: null }));
  getAdminUser.mock.mockImplementation(async () => null);
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => null);
  getPortalOverview.mock.mockImplementation(async () => EMPTY_OVERVIEW);
});

function signedInMember() {
  auth.mock.mockImplementation(async () => ({ userId: "user_abc" }));
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => MEMBER);
}

// ── Unauthenticated access ───────────────────────────────────────────────────

test("/portal redirects unauthenticated users to sign-in", async () => {
  auth.mock.mockImplementation(async () => ({ userId: null }));

  await assert.rejects(
    () => PortalPage(),
    (error: unknown) => {
      assert.ok(error instanceof RedirectError);
      assert.equal(error.destination, "/sign-in?redirect_url=/portal");
      return true;
    },
  );

  assert.equal(
    findClientMembershipByClerkUserId.mock.callCount(),
    0,
    "membership must not be looked up before auth passes",
  );
});

test("the portal layout also redirects unauthenticated users", async () => {
  auth.mock.mockImplementation(async () => ({ userId: null }));

  await assert.rejects(
    () => PortalLayout({ children: null }),
    (error: unknown) => {
      assert.ok(error instanceof RedirectError);
      assert.equal(error.destination, "/sign-in?redirect_url=/portal");
      return true;
    },
  );
});

test("/portal reads no client data for an unauthenticated visitor", async () => {
  auth.mock.mockImplementation(async () => ({ userId: null }));

  await assert.rejects(() => PortalPage());

  assert.equal(getPortalOverview.mock.callCount(), 0);
});

// ── Signed in, but no client relationship ────────────────────────────────────

test("a signed-in user with no membership sees the no-relationship message", async () => {
  auth.mock.mockImplementation(async () => ({ userId: "user_abc" }));
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => null);

  const element = await PortalLayout({ children: null });
  const html = renderToStaticMarkup(element);

  assert.match(html, /We couldn’t find your account\./);
  assert.match(html, /signed in as sam@example\.test, but no client is linked/);
  assert.match(html, /Use another email/);
  assert.match(html, /mailto:/);
  assert.doesNotMatch(
    html,
    /portal-shell/,
    "the authenticated portal shell must not render without a membership",
  );
});

test("the no-membership layout does not render the portal navigation", async () => {
  auth.mock.mockImplementation(async () => ({ userId: "user_abc" }));
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => null);

  const html = renderToStaticMarkup(await PortalLayout({ children: null }));

  assert.doesNotMatch(html, /href="\/portal\/contracts"/);
  assert.doesNotMatch(html, /Sign out/);
});

test("an admin with no membership is pointed to the admin console", async () => {
  auth.mock.mockImplementation(async () => ({ userId: "user_admin" }));
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => null);
  getAdminUser.mock.mockImplementation(async () => ({ id: "user_admin" }));

  const html = renderToStaticMarkup(await PortalLayout({ children: null }));

  assert.match(html, /href="\/admin"/);
  assert.doesNotMatch(html, /We couldn’t find your account/);
  assert.doesNotMatch(html, /portal-shell/);
});

test("a member is never sent to the admin check", async () => {
  signedInMember();

  await PortalLayout({ children: null });

  assert.equal(getAdminUser.mock.callCount(), 0);
});

test("/portal renders nothing when the user has no membership", async () => {
  auth.mock.mockImplementation(async () => ({ userId: "user_abc" }));
  findClientMembershipByClerkUserId.mock.mockImplementation(async () => null);

  const result = await PortalPage();

  assert.equal(result, null, "the layout owns the no-membership state");
  assert.equal(getPortalOverview.mock.callCount(), 0);
});

// ── Signed in with a membership ──────────────────────────────────────────────

test("/portal loads relationship-scoped data for a member", async () => {
  signedInMember();

  const element = await PortalPage();
  assert.ok(element);

  assert.equal(getPortalOverview.mock.callCount(), 1);
  assert.deepEqual(getPortalOverview.mock.calls[0].arguments, ["rel-1"]);
});

test("/portal looks the membership up by the authenticated Clerk user id", async () => {
  signedInMember();

  await PortalPage();

  assert.deepEqual(findClientMembershipByClerkUserId.mock.calls[0].arguments, [
    "user_abc",
  ]);
});

test("/portal lists only what the client can act on under Your move", async () => {
  signedInMember();
  getPortalOverview.mock.mockImplementation(async () => busyOverview());

  const html = renderToStaticMarkup(await PortalPage());

  assert.match(html, /Your move/);
  assert.match(html, /Two things need you\. Everything else is on track\./);
  // The milestone waiting on the client's approval.
  assert.match(html, /Review “Order dashboard”/);
  assert.match(html, /Order system, milestone 3\. Ready since Nov 13\./);
  // The attached invoice opens its Stripe link; the pending gate is not a move.
  assert.match(html, /Pay Milestone 2, <span class="tab">\$2,400\.00<\/span>/);
  assert.match(
    html,
    /href="https:\/\/invoice\.stripe\.com\/i\/test_m2"[^>]*>Pay invoice/,
  );
  assert.doesNotMatch(html, /Pay Launch/);
});

test("/portal does not offer review for a milestone without required approval", async () => {
  signedInMember();
  const overview = busyOverview();
  overview.projects[0].milestones[1].approvalRequired = false;
  overview.gates = [];
  getPortalOverview.mock.mockImplementation(async () => overview);

  const html = renderToStaticMarkup(await PortalPage());

  assert.doesNotMatch(html, /Your move/);
  assert.match(html, /Nothing needs you right now\./);
  assert.match(html, /You’re all caught up\./);
});

test("/portal builds recent activity from stored timestamps", async () => {
  signedInMember();
  getPortalOverview.mock.mockImplementation(async () => busyOverview());

  const html = renderToStaticMarkup(await PortalPage());

  assert.match(html, /Destin marked “Order dashboard” ready for your review\./);
  assert.match(html, /Milestone 2 invoice sent\./);
  assert.match(html, /Deposit received\. Thank you\./);
  assert.match(html, /You approved “Discovery”\./);
  assert.match(html, /Last update from Destin: /);
});

test("/portal greets the signed-in user by first name", async () => {
  signedInMember();

  const html = renderToStaticMarkup(await PortalPage());

  assert.match(html, /Good (morning|afternoon|evening), Sam\./);
});

test("/portal shows the first-visit welcome before anything exists", async () => {
  signedInMember();

  const html = renderToStaticMarkup(await PortalPage());

  assert.doesNotMatch(html, /Your move/);
  assert.match(html, /Welcome to your portal\./);
});

test("/portal shows the error state when the overview fails to load", async (t) => {
  signedInMember();
  getPortalOverview.mock.mockImplementation(async () => {
    throw new Error("database down");
  });
  t.mock.method(console, "error", () => {});

  const html = renderToStaticMarkup(await PortalPage());

  assert.match(html, /Something went wrong\./);
  assert.doesNotMatch(html, /Your move/);
});
