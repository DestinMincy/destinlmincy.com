import { SignOutButton } from "@clerk/nextjs";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AppClerkProvider } from "@/components/auth/AppClerkProvider";
import { AccountMenu } from "@/components/portal/AccountMenu";
import { PortalNav } from "@/components/portal/PortalNav";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getAdminUser } from "@/lib/auth/require-admin";
import { getPortalMembership } from "@/lib/portal/membership";
import { countPortalPaymentsDue } from "@/lib/portal/queries";
import { site } from "@/lib/site";

import "@/app/styles/portal-a.css";

/** Signed in, but no portal to show (P02): one panel under the logo. */
function PortalNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main id="main" className="po-nolink">
      <img src="/img/brand/dlm-logo--hex-112.png" alt="Destin L Mincy" width="40" height="40" />
      <section className="panel po-state po-state--stack" aria-labelledby="po-nolink-title">
        <h1 className="po-state__title" id="po-nolink-title">
          {title}
        </h1>
        {children}
      </section>
    </main>
  );
}

/**
 * Clerk's client side (Sign out, the account menu) is loaded here and in the
 * other signed-in areas only, not for the public site. It wraps every portal
 * state, including the no-account screen with its Sign out button.
 */
export default async function PortalLayout({ children }: { children: ReactNode }) {
  // Auth and the membership check run first (they may redirect), exactly as
  // before; only what they render is wrapped.
  return <AppClerkProvider>{await portalContent(children)}</AppClerkProvider>;
}

async function portalContent(children: ReactNode) {
  const { userId, membership } = await getPortalMembership();

  if (!userId) {
    redirect("/sign-in?redirect_url=/portal");
  }

  if (!membership) {
    // Sign-in lands everyone on /portal, so admins (who usually have no
    // client membership) need a way through to the operator console. The
    // admin check and the email below share one Clerk fetch (getCurrentUser).
    const admin = await getAdminUser();

    if (admin) {
      return (
        <PortalNotice title="You are signed in as an admin">
          <p className="po-state__text">
            This account is not attached to a client relationship, so there is
            no portal to show. Manage clients from the admin console.
          </p>
          <div className="po-state__actions">
            <Link href="/admin" className="btn btn--primary btn--sm">
              Go to admin
            </Link>
            <SignOutButton redirectUrl="/sign-in">
              <button type="button" className="btn btn--quiet btn--sm">
                Sign out
              </button>
            </SignOutButton>
          </div>
        </PortalNotice>
      );
    }

    const signedInAs = (await getCurrentUser())?.primaryEmailAddress?.emailAddress;

    return (
      <PortalNotice title="We couldn’t find your account.">
        <p className="po-state__text">
          {signedInAs ? `You’re signed in as ${signedInAs}, but no` : "No"} client
          is linked to that email. Sign in with the email on your proposal, or ask
          Destin to add this one.
        </p>
        <div className="po-state__actions">
          <SignOutButton redirectUrl="/sign-in">
            <button type="button" className="btn btn--secondary btn--sm">
              Use another email
            </button>
          </SignOutButton>
          <a className="btn btn--quiet btn--sm" href={`mailto:${site.email}`}>
            Email Destin
          </a>
        </div>
      </PortalNotice>
    );
  }

  const [user, paymentsDue] = await Promise.all([
    getCurrentUser(),
    countPortalPaymentsDue(membership.clientRelationshipId),
  ]);
  const name =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
    user?.primaryEmailAddress?.emailAddress ||
    "Account";
  const email = user?.primaryEmailAddress?.emailAddress ?? "";

  return (
    <div className="portal-shell">
      <header className="pt-header">
        <div className="pt-header__brand">
          <Link href="/portal" aria-label="Portal overview">
            <img src="/img/brand/dlm-logo--hex-112.png" alt="Destin L Mincy" width="24" height="24" />
          </Link>
          <span className="pt-header__divider" aria-hidden="true" />
          <span className="pt-header__client">{membership.clientRelationshipName}</span>
        </div>
        <PortalNav variant="bar" paymentsDue={paymentsDue} />
        <span className="pt-header__spacer" />
        <a className="pt-header__message" href={`mailto:${site.email}`}>
          Message Destin
        </a>
        <AccountMenu name={name} email={email} />
      </header>
      <main id="main" className="pt-main">
        {children}
      </main>
      <PortalNav variant="tabs" paymentsDue={paymentsDue} />
    </div>
  );
}
