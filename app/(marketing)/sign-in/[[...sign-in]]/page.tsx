import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";

import { clerkAuthPageAppearance } from "@/lib/auth/clerk-appearance";

import { AuthFrame } from "../auth-frame";

export const metadata: Metadata = {
  title: "Sign In",
};

/** M12 Sign in. Clerk's component, themed, inside the board's panel. */
export default function SignInPage() {
  return (
    <AuthFrame title="Sign in to your portal" intro="Use the email Destin invited.">
      <SignIn appearance={clerkAuthPageAppearance} />
    </AuthFrame>
  );
}
