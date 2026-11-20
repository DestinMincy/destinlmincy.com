import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";

import { clerkAuthPageAppearance } from "@/lib/auth/clerk-appearance";

import { AuthFrame } from "../../sign-in/auth-frame";

export const metadata: Metadata = {
  title: "Sign Up",
};

/** M13 Sign up. Clerk's component, themed, inside the board's panel. */
export default function SignUpPage() {
  return (
    <AuthFrame
      title="Create your account"
      intro="Use the email on your proposal so your portal connects automatically."
    >
      <SignUp appearance={clerkAuthPageAppearance} />
    </AuthFrame>
  );
}
