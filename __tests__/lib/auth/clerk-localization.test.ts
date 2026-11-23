import assert from "node:assert/strict";
import test from "node:test";

import { clerkLocalizationFor } from "@/lib/auth/clerk-localization";

/**
 * Boards M12 and M13: the sign-up start button reads "Create account" and
 * sign-in keeps Clerk's "Continue". Clerk has one shared key for that
 * button, so the override must stay on the sign-up start page.
 */
test("the sign-up start page labels the primary button as on M13", () => {
  for (const path of ["/sign-up", "/sign-up/"]) {
    assert.equal(clerkLocalizationFor(path).formButtonPrimary, "Create account");
  }
});

test("sign-in, later sign-up steps and the rest of the app keep Clerk's button", () => {
  for (const path of [
    "/sign-in",
    "/sign-in/factor-one",
    "/sign-up/verify-email-address",
    "/sign-up/continue",
    "/portal",
    "/",
    null,
  ]) {
    assert.equal("formButtonPrimary" in clerkLocalizationFor(path), false, String(path));
  }
});

test("the footer links are worded as on the boards on every route", () => {
  for (const path of ["/sign-in", "/sign-up", "/portal"]) {
    const localization = clerkLocalizationFor(path);
    assert.equal(localization.signIn.start.actionLink, "Create your account");
    assert.equal(localization.signUp.start.actionLink, "Sign in");
  }
});

test("the same route returns the same object, so Clerk is not re-configured", () => {
  assert.equal(clerkLocalizationFor("/sign-up"), clerkLocalizationFor("/sign-up/"));
  assert.equal(clerkLocalizationFor("/sign-in"), clerkLocalizationFor("/portal"));
});
