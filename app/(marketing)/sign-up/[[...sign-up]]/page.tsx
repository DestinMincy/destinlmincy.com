import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";

import { clerkSignUpAppearance } from "@/lib/auth/clerk-appearance";

import { AuthFrame } from "../../sign-in/auth-frame";

export const metadata: Metadata = {
  title: "Sign Up",
  // Account screens: keep them out of search results.
  robots: { index: false },
};

/**
 * M13 Sign up. Clerk's component, themed, inside the board's panel. Email
 * only: provider buttons are hidden (owner decision 2026-11-25). The form's
 * fields come from the Clerk instance settings (email only, no username,
 * phone or password).
 */
export default function SignUpPage() {
  return (
    <AuthFrame
      title="Create your account"
      intro="Use the email on your proposal so your portal connects automatically."
    >
      <SignUp appearance={clerkSignUpAppearance} />
    </AuthFrame>
  );
}
