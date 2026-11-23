"use client";

import { ClerkProvider } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { clerkLocalizationFor } from "@/lib/auth/clerk-localization";

/**
 * Clerk for the whole app, with the localization picked by route. It is a
 * client component only because the choice needs the current pathname: the
 * root layout does not re-render when the visitor moves between sign-in and
 * sign-up, and Clerk re-reads `localization` whenever the object changes.
 */
export function AppClerkProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ClerkProvider localization={clerkLocalizationFor(pathname)}>
      {children}
    </ClerkProvider>
  );
}
