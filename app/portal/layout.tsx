import { auth, currentUser } from "@clerk/nextjs/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { AccountMenu } from "@/components/portal/AccountMenu";
import { PortalNav } from "@/components/portal/PortalNav";
import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { getAdminUser } from "@/lib/auth/require-admin";
import { countPortalPaymentsDue } from "@/lib/portal/queries";
import { site } from "@/lib/site";

function PortalNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pt-notice">
      <img src="/img/brand/dlm-logo--hex.png" alt="Destin L Mincy" width="40" height="40" />
      <h1 className="disp pt-notice__title">{title}</h1>
      {children}
    </div>
  );
}

export default async function PortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in?redirect_url=/portal");
  }

  const membership = await findClientMembershipByClerkUserId(userId);

  if (!membership) {
    // Sign-in lands everyone on /portal, so admins (who usually have no
    // client membership) need a way through to the operator console.
    const admin = await getAdminUser();

    if (admin) {
      return (
        <PortalNotice title="You are signed in as an admin">
          <p className="lede">
            This account is not attached to a client relationship, so there is
            no portal to show. Manage clients from the admin console.
          </p>
          <Link href="/admin" className="btn btn--primary">
            Go to admin
          </Link>
        </PortalNotice>
      );
    }

    return (
      <PortalNotice title="No client relationship on file">
        <p className="lede">
          This account is not linked to a client relationship yet. Email{" "}
          <a href={`mailto:${site.email}`}>{site.email}</a> and we will get
          you connected.
        </p>
      </PortalNotice>
    );
  }

  const [user, paymentsDue] = await Promise.all([
    currentUser(),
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
            <img src="/img/brand/dlm-logo--hex.png" alt="Destin L Mincy" width="24" height="24" />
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
