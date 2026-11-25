/**
 * Visual-test stand-in for `@clerk/nextjs/server`.
 *
 * Loaded ONLY by `next dev` when `VISUAL_AUTH_STUB=1` (see `next.config.ts`).
 * `next build` and `next start` never resolve this file, so production auth is
 * always real Clerk. The identity comes from the `vh_user` cookie set by the
 * screenshot script: `admin`, `client`, or absent (signed out).
 *
 * The admin email must be in `ADMIN_EMAILS` and the client id must match the
 * `ClientUser` row created by `tests/visual/seed.ts`.
 */
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

type Identity = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
};

// The end-to-end run (tests/e2e) points these at real inboxes so the signer
// check and the notification emails line up with an address that exists.
const IDENTITIES: Record<string, Identity> = {
  admin: {
    id: "user_visual_admin",
    email: process.env.VISUAL_ADMIN_EMAIL || "admin@visual.test",
    firstName: "Destin",
    lastName: "Mincy",
  },
  client: {
    id: "user_visual_client",
    email: process.env.VISUAL_CLIENT_EMAIL || "sam@laurelbakery.test",
    firstName: "Sam",
    lastName: "Ridley",
  },
};

async function currentIdentity(): Promise<Identity | null> {
  const store = await cookies();
  return IDENTITIES[store.get("vh_user")?.value ?? ""] ?? null;
}

export async function auth() {
  const identity = await currentIdentity();
  return {
    userId: identity?.id ?? null,
    sessionId: identity ? "sess_visual" : null,
    has: () => true,
    protect: async () => {
      if (!identity) throw new Error("Signed out (visual stub)");
    },
  };
}

export async function currentUser() {
  const identity = await currentIdentity();
  if (!identity) return null;
  const email = {
    id: "idn_visual",
    emailAddress: identity.email,
    verification: { status: "verified" as const },
  };
  return {
    id: identity.id,
    firstName: identity.firstName,
    lastName: identity.lastName,
    fullName: `${identity.firstName} ${identity.lastName}`,
    imageUrl: "",
    primaryEmailAddress: email,
    primaryEmailAddressId: email.id,
    emailAddresses: [email],
  };
}

export async function clerkClient() {
  return {
    users: {
      getUserList: async () => ({ data: [], totalCount: 0 }),
      getUser: async (id: string) => {
        const identity = Object.values(IDENTITIES).find((i) => i.id === id);
        return {
          id,
          emailAddresses: identity
            ? [{ emailAddress: identity.email, verification: { status: "verified" } }]
            : [],
        };
      },
    },
    invitations: {
      createInvitation: async () => ({ id: `inv_visual_${Date.now()}` }),
      revokeInvitation: async () => ({}),
    },
  };
}

export function createRouteMatcher(patterns: string[]) {
  const regexes = patterns.map((p) => new RegExp(`^${p}$`));
  return (req: NextRequest) => regexes.some((r) => r.test(req.nextUrl.pathname));
}

type Handler = (
  authFn: { protect: () => Promise<void> },
  req: NextRequest,
) => Promise<unknown> | unknown;

export function clerkMiddleware(handler: Handler) {
  return async (req: NextRequest) => {
    const signedIn = Boolean(IDENTITIES[req.cookies.get("vh_user")?.value ?? ""]);
    let blocked = false;
    await handler(
      {
        protect: async () => {
          if (!signedIn) blocked = true;
        },
      },
      req,
    );
    if (blocked) {
      return NextResponse.redirect(new URL("/sign-in", req.url));
    }
    return NextResponse.next();
  };
}
