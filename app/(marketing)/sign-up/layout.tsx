import type { ReactNode } from "react";

import { AppClerkProvider } from "@/components/auth/AppClerkProvider";

/** Clerk's sign-up form needs its provider; the rest of the public site does not. */
export default function SignUpLayout({ children }: { children: ReactNode }) {
  return <AppClerkProvider>{children}</AppClerkProvider>;
}
