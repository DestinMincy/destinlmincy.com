"use server";

import { getAdminUser } from "@/lib/auth/require-admin";

/**
 * Tells the header's account menu whether to show the admin console link.
 * Runs on the server because the `ADMIN_EMAILS` allowlist is not public.
 * This only decides what the menu shows; every /admin page and action
 * still checks the allowlist itself.
 */
export async function getHeaderRole(): Promise<{ isAdmin: boolean }> {
  try {
    return { isAdmin: (await getAdminUser()) !== null };
  } catch {
    return { isAdmin: false };
  }
}
