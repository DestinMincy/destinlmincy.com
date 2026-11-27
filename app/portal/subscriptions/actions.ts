"use server";

import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import { getStripe, openBillingPortal, startSubscriptionCheckout } from "@/lib/billing/subscriptions";
import { site } from "@/lib/site";

/**
 * Portal billing actions (Unit 18). The relationship always comes from the
 * signed-in client's own membership, never from the form, so a client can
 * only act on their own relationship's subscriptions. Each ends in a redirect:
 * to Stripe, or back to the page with `?billing=<outcome>`.
 */

const PAGE = "/portal/subscriptions";

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL?.trim() || site.url).replace(/\/+$/, "");
}

async function clientMembership() {
  const { userId } = await auth();
  if (!userId) redirect(`/sign-in?redirect_url=${PAGE}`);
  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership) redirect(PAGE);
  return membership;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** "Set up payment": opens Stripe Checkout for one Awaiting payment subscription. */
export async function startSubscriptionCheckoutAction(subscriptionId: string): Promise<void> {
  const membership = await clientMembership();
  const stripe = getStripe();
  if (!stripe) redirect(`${PAGE}?billing=unavailable`);

  let url: string | null = null;
  let outcome = "error";
  try {
    const viewerEmail = (await currentUser())?.primaryEmailAddress?.emailAddress ?? "";
    const result = await startSubscriptionCheckout(stripe, {
      clientRelationshipId: membership.clientRelationshipId,
      recordId: subscriptionId,
      viewerEmail,
      appUrl: appUrl(),
    });
    if (result.status === "redirect") url = result.url;
    else outcome = result.status;
  } catch (error: unknown) {
    console.error("Failed to start subscription checkout", message(error));
  }
  // redirect() throws, so it stays outside the try.
  redirect(url ?? `${PAGE}?billing=${outcome}`);
}

/** "Manage billing" and "Update card": Stripe's billing portal. */
export async function openBillingPortalAction(): Promise<void> {
  const membership = await clientMembership();
  const stripe = getStripe();
  if (!stripe) redirect(`${PAGE}?billing=unavailable`);

  let url: string | null = null;
  try {
    url = await openBillingPortal(stripe, membership.clientRelationshipId, `${appUrl()}${PAGE}`);
  } catch (error: unknown) {
    console.error("Failed to open the billing portal", message(error));
  }
  redirect(url ?? `${PAGE}?billing=error`);
}
