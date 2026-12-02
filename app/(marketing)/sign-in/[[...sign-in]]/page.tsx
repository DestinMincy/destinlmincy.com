import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";

import { clerkAuthPageAppearance } from "@/lib/auth/clerk-appearance";

import { AuthFrame } from "../auth-frame";

export const metadata: Metadata = {
  title: "Sign In",
  // Account screens: keep them out of search results.
  robots: { index: false },
};

/**
 * M12 Sign in. Clerk's component, themed, inside the board's panel. Apple,
 * Facebook, Google and email all sign in; `transferable={false}` stops a
 * provider sign-in with an unknown email from creating an account, because
 * accounts are only opened from the email-only sign-up (owner decision
 * 2026-11-25).
 */
export default function SignInPage() {
  return (
    <AuthFrame title="Sign in to your portal" intro="Use the email Destin invited.">
      <SignIn appearance={clerkAuthPageAppearance} transferable={false} />
    </AuthFrame>
  );
}
