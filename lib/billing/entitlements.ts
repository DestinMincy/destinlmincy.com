/**
 * Server-side subscription access resolution (Unit 10).
 *
 * Two sources of truth are combined here:
 *
 * 1. `SubscriptionReference` rows, which the admin owns. They carry the
 *    service category, the admin-managed status, and the paid-period end.
 * 2. Clerk Billing entitlements, checked through the session `has()` helper,
 *    which is trusted server-side state rather than a browser-supplied claim.
 *
 * Precedence is deliberate and follows the documented rules in
 * `context/specs/10-clerk-subscriptions.md` and `context/architecture.md`:
 *
 * - An admin override wins outright. It is the documented escape hatch.
 * - An ACTIVE record must still be backed by the Clerk entitlement whenever an
 *   entitlement key is configured on the record. Without that check the
 *   entitlement key is decorative.
 * - A CANCELED record keeps access until the paid period ends. This is the
 *   app's own documented grace rule, so it intentionally does not require a
 *   live Clerk entitlement: Clerk normally drops the entitlement at
 *   cancellation, and honoring that would cut access the client already paid
 *   for.
 *
 * The module is pure so the rules can be unit tested without Clerk or a
 * database. Callers supply the already-resolved entitlement boolean.
 */

/** Why access resolved the way it did. Safe to surface in admin tooling. */
export type SubscriptionAccessReason =
  /** Admin override is in force; it outranks entitlement and period checks. */
  | "ADMIN_OVERRIDE"
  /** Active record backed by a matching Clerk Billing entitlement. */
  | "ENTITLED"
  /**
   * Active record with no entitlement key configured. Nothing exists to check
   * against Clerk, so the admin-managed status is the only available signal.
   */
  | "NO_ENTITLEMENT_KEY"
  /** Active record whose configured Clerk entitlement is not held. */
  | "ENTITLEMENT_MISSING"
  /** Canceled record still inside the paid period. */
  | "PAID_PERIOD_REMAINING"
  /** Canceled record past the paid period, or with no period end recorded. */
  | "PAID_PERIOD_ENDED"
  /** Any other status (PAST_DUE, PAUSED) does not grant access. */
  | "STATUS_INACTIVE";

export interface SubscriptionAccessInput {
  status: string;
  currentPeriodEndsAt: Date | null;
  entitlementKey: string | null;
}

export interface SubscriptionAccess {
  /** Whether the client should receive the service right now. */
  active: boolean;
  reason: SubscriptionAccessReason;
}

/**
 * Resolve whether a subscription record grants service access.
 *
 * `clerkEntitled` must come from trusted server-side Clerk state (the session
 * `has()` helper or the Clerk backend API). Pass `false` when no entitlement
 * key is configured or the check could not be completed: a record with a
 * configured key is denied rather than granted when the check fails, so a
 * Clerk outage cannot silently widen access.
 *
 * `now` is injectable so period-boundary behavior is testable.
 */
export function resolveSubscriptionAccess(
  subscription: SubscriptionAccessInput,
  clerkEntitled: boolean,
  now: Date = new Date(),
): SubscriptionAccess {
  if (subscription.status === "OVERRIDDEN") {
    return { active: true, reason: "ADMIN_OVERRIDE" };
  }

  if (subscription.status === "ACTIVE") {
    if (!subscription.entitlementKey) {
      return { active: true, reason: "NO_ENTITLEMENT_KEY" };
    }
    return clerkEntitled
      ? { active: true, reason: "ENTITLED" }
      : { active: false, reason: "ENTITLEMENT_MISSING" };
  }

  if (subscription.status === "CANCELED") {
    const endsAt = subscription.currentPeriodEndsAt;
    if (endsAt && now.getTime() < endsAt.getTime()) {
      return { active: true, reason: "PAID_PERIOD_REMAINING" };
    }
    return { active: false, reason: "PAID_PERIOD_ENDED" };
  }

  return { active: false, reason: "STATUS_INACTIVE" };
}

/**
 * The subscription state the portal shows, resolved from the relationship's
 * own record only.
 *
 * Clerk Billing in this app is per user (no organizations), so the session
 * `has()` result belongs to whoever is viewing: a second client user in the
 * same relationship, who is not the payer, does not hold the feature.
 * Subscriptions are display only (owner decision; nothing is gated until the
 * owner defines what a subscription unlocks), so the display ignores the
 * viewer's entitlement and every client user in the relationship sees the
 * same state. `resolveSubscriptionAccess` stays for when gating is defined.
 */
export function resolveSubscriptionDisplay(
  subscription: Pick<SubscriptionAccessInput, "status" | "currentPeriodEndsAt">,
  now: Date = new Date(),
): SubscriptionAccess {
  return resolveSubscriptionAccess({ ...subscription, entitlementKey: null }, false, now);
}

/**
 * Whether a subscription record needs a Clerk entitlement lookup at all.
 *
 * Only ACTIVE records consult Clerk: overrides and the paid-period grace rule
 * are resolved from app-owned state, so skipping the lookup avoids spending a
 * check whose result cannot change the outcome.
 */
export function needsEntitlementCheck(
  subscription: Pick<SubscriptionAccessInput, "status" | "entitlementKey">,
): boolean {
  return subscription.status === "ACTIVE" && Boolean(subscription.entitlementKey);
}
