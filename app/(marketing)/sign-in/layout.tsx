import type { ReactNode } from "react";

import { AppClerkProvider } from "@/components/auth/AppClerkProvider";

/** Clerk's sign-in form needs its provider; the rest of the public site does not. */
export default function SignInLayout({ children }: { children: ReactNode }) {
  return <AppClerkProvider>{children}</AppClerkProvider>;
}
