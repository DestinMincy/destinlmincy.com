"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";

import { clerkAppearance } from "@/lib/auth/clerk-appearance";
import { getHeaderRole } from "@/lib/auth/header-role";

const userButtonAppearance = {
  ...clerkAppearance,
  elements: {
    ...clerkAppearance.elements,
    avatarBox: "site-header__avatar",
    userButtonPopoverCard: "site-header__account-card",
  },
} as const;

function PortalIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function AdminIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d="M8 1.5 13.6 4.75v6.5L8 14.5 2.4 11.25v-6.5z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="8" cy="8" r="2" fill="currentColor" />
    </svg>
  );
}

/**
 * The header's account control, built from Clerk's own components:
 * a sign-in button when signed out, and Clerk's user menu (manage
 * account, sign out) when signed in, with links to the client portal
 * and, for admins, the operator console.
 */
export function HeaderAuth() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!isSignedIn) {
      setIsAdmin(false);
      return;
    }

    let cancelled = false;
    getHeaderRole().then(
      (role) => {
        if (!cancelled) setIsAdmin(role.isAdmin);
      },
      () => {
        if (!cancelled) setIsAdmin(false);
      },
    );

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, userId]);

  if (!isLoaded) {
    // Holds the space so the header does not jump once Clerk loads.
    return <div className="site-header__auth" aria-hidden="true" />;
  }

  if (!isSignedIn) {
    return (
      <div className="site-header__auth">
        {/* Without the force URLs, Clerk returns to the page the button
            was clicked on; a client login should always open the portal. */}
        <SignInButton
          forceRedirectUrl="/portal"
          signUpForceRedirectUrl="/portal"
        >
          <button
            type="button"
            className="button button--secondary button--compact site-header__signin"
          >
            Client login
          </button>
        </SignInButton>
      </div>
    );
  }

  return (
    <div className="site-header__auth">
      <UserButton appearance={userButtonAppearance}>
        <UserButton.MenuItems>
          <UserButton.Link
            label="Client Portal"
            labelIcon={<PortalIcon />}
            href="/portal"
          />
          {isAdmin ? (
            <UserButton.Link
              label="Admin console"
              labelIcon={<AdminIcon />}
              href="/admin"
            />
          ) : null}
          <UserButton.Action label="manageAccount" />
          <UserButton.Action label="signOut" />
        </UserButton.MenuItems>
      </UserButton>
    </div>
  );
}
