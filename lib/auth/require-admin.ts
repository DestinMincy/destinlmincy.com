import { notFound, redirect } from "next/navigation";

import { isAdminEmail } from "@/lib/auth/admin-allowlist";
import { getCurrentUser } from "@/lib/auth/current-user";

type ClerkUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

function isVerifiedAdmin(user: ClerkUser): boolean {
  const primaryEmail = user.primaryEmailAddress;
  return (
    primaryEmail?.verification?.status === "verified" &&
    isAdminEmail(primaryEmail.emailAddress)
  );
}

export async function getAdminUser() {
  const user = await getCurrentUser();
  return user && isVerifiedAdmin(user) ? user : null;
}

export async function requireAdminForPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/sign-in");
  }

  if (!isVerifiedAdmin(user)) {
    notFound();
  }

  return user;
}
