"use client";

import { useClerk } from "@clerk/nextjs";
import type { ReactNode } from "react";

/**
 * Opens Clerk's user profile, where Clerk Billing keeps the plan and payment
 * method ("Manage billing" and "Update card" on P08).
 */
export function OpenBillingButton({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const clerk = useClerk();
  return (
    <button
      type="button"
      className={className}
      onClick={() => clerk.openUserProfile()}
    >
      {children}
    </button>
  );
}
