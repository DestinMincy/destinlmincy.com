/**
 * Clerk wording that differs from Clerk's defaults, as on boards M12 (sign in)
 * and M13 (sign up).
 *
 * The footer links have their own keys. The primary button does not: Clerk
 * has one `formButtonPrimary` ("Continue") shared by sign-in, sign-up and
 * every later step, and no sign-up key for it. M12 keeps "Continue" and M13
 * reads "Create account", so the override applies on the sign-up start page
 * only. The objects are module constants so Clerk sees a new localization
 * only when the route actually changes.
 */
const base = {
  signIn: { start: { actionText: "New client?", actionLink: "Create your account" } },
  signUp: { start: { actionText: "Already have an account?", actionLink: "Sign in" } },
};

type AppClerkLocalization = typeof base & { formButtonPrimary?: string };

const signUpStart: AppClerkLocalization = { ...base, formButtonPrimary: "Create account" };

/** The sign-up start page. Later steps live under /sign-up/... and keep "Continue". */
const SIGN_UP_START_PATH = "/sign-up";

export function clerkLocalizationFor(pathname: string | null): AppClerkLocalization {
  const path = pathname && pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return path === SIGN_UP_START_PATH ? signUpStart : base;
}
