import assert from "node:assert/strict";
import { test } from "node:test";

import {
  needsEntitlementCheck,
  resolveSubscriptionAccess,
  resolveSubscriptionDisplay,
} from "@/lib/billing/entitlements";

const NOW = new Date("2026-06-15T12:00:00.000Z");
const FUTURE = new Date("2026-07-01T00:00:00.000Z");
const PAST = new Date("2026-06-01T00:00:00.000Z");

test("an ACTIVE record with a configured entitlement the user lacks is denied", () => {
  const access = resolveSubscriptionAccess(
    { status: "ACTIVE", currentPeriodEndsAt: FUTURE, entitlementKey: "hosting" },
    false,
    NOW,
  );
  assert.deepEqual(access, { active: false, reason: "ENTITLEMENT_MISSING" });
});

test("an ACTIVE record backed by a held entitlement is granted", () => {
  const access = resolveSubscriptionAccess(
    { status: "ACTIVE", currentPeriodEndsAt: FUTURE, entitlementKey: "hosting" },
    true,
    NOW,
  );
  assert.deepEqual(access, { active: true, reason: "ENTITLED" });
});

test("the entitlement result changes the outcome for an ACTIVE record", () => {
  const record = {
    status: "ACTIVE",
    currentPeriodEndsAt: FUTURE,
    entitlementKey: "hosting",
  };
  // Regression guard for the `clerkEntitled || true` defect: the two calls
  // must not agree.
  assert.notEqual(
    resolveSubscriptionAccess(record, true, NOW).active,
    resolveSubscriptionAccess(record, false, NOW).active,
  );
});

test("an ACTIVE record with no entitlement key falls back to admin status", () => {
  const access = resolveSubscriptionAccess(
    { status: "ACTIVE", currentPeriodEndsAt: null, entitlementKey: null },
    false,
    NOW,
  );
  assert.deepEqual(access, { active: true, reason: "NO_ENTITLEMENT_KEY" });
});

test("a CANCELED record keeps access until the paid period ends", () => {
  const access = resolveSubscriptionAccess(
    { status: "CANCELED", currentPeriodEndsAt: FUTURE, entitlementKey: "hosting" },
    false,
    NOW,
  );
  assert.deepEqual(access, { active: true, reason: "PAID_PERIOD_REMAINING" });
});

test("an expired CANCELED record loses access", () => {
  const access = resolveSubscriptionAccess(
    { status: "CANCELED", currentPeriodEndsAt: PAST, entitlementKey: "hosting" },
    true,
    NOW,
  );
  assert.deepEqual(access, { active: false, reason: "PAID_PERIOD_ENDED" });
});

test("a CANCELED record with no recorded period end loses access", () => {
  const access = resolveSubscriptionAccess(
    { status: "CANCELED", currentPeriodEndsAt: null, entitlementKey: null },
    true,
    NOW,
  );
  assert.deepEqual(access, { active: false, reason: "PAID_PERIOD_ENDED" });
});

test("the paid period boundary is exclusive at the exact end instant", () => {
  const access = resolveSubscriptionAccess(
    { status: "CANCELED", currentPeriodEndsAt: NOW, entitlementKey: null },
    true,
    NOW,
  );
  assert.equal(access.active, false);
});

test("an admin override grants access without a Clerk entitlement", () => {
  const access = resolveSubscriptionAccess(
    { status: "OVERRIDDEN", currentPeriodEndsAt: PAST, entitlementKey: "hosting" },
    false,
    NOW,
  );
  assert.deepEqual(access, { active: true, reason: "ADMIN_OVERRIDE" });
});

test("PAST_DUE and PAUSED do not grant access even when entitled", () => {
  for (const status of ["PAST_DUE", "PAUSED"]) {
    const access = resolveSubscriptionAccess(
      { status, currentPeriodEndsAt: FUTURE, entitlementKey: "hosting" },
      true,
      NOW,
    );
    assert.deepEqual(
      access,
      { active: false, reason: "STATUS_INACTIVE" },
      `${status} should not grant access`,
    );
  }
});

test("an unknown status does not grant access", () => {
  const access = resolveSubscriptionAccess(
    { status: "SOMETHING_NEW", currentPeriodEndsAt: FUTURE, entitlementKey: null },
    true,
    NOW,
  );
  assert.deepEqual(access, { active: false, reason: "STATUS_INACTIVE" });
});

test("only ACTIVE records with a key need a Clerk lookup", () => {
  assert.equal(
    needsEntitlementCheck({ status: "ACTIVE", entitlementKey: "hosting" }),
    true,
  );
  assert.equal(
    needsEntitlementCheck({ status: "ACTIVE", entitlementKey: null }),
    false,
  );
  assert.equal(
    needsEntitlementCheck({ status: "OVERRIDDEN", entitlementKey: "hosting" }),
    false,
  );
  assert.equal(
    needsEntitlementCheck({ status: "CANCELED", entitlementKey: "hosting" }),
    false,
  );
});

/**
 * Portal display (display only, owner decision): the relationship's record
 * decides, so the payer and every other client user see the same state.
 */
test("display shows an active record as active whoever is viewing", () => {
  const record = {
    status: "ACTIVE",
    currentPeriodEndsAt: null,
    entitlementKey: "hosting",
  };

  // No viewer entitlement is passed at all: there is nothing per viewer.
  assert.deepEqual(resolveSubscriptionDisplay(record), {
    active: true,
    reason: "NO_ENTITLEMENT_KEY",
  });
});

test("display keeps the paid-period rule for a canceled record", () => {
  const now = new Date("2026-11-23T00:00:00Z");
  const base = { status: "CANCELED", entitlementKey: "hosting" };

  assert.deepEqual(
    resolveSubscriptionDisplay(
      { ...base, currentPeriodEndsAt: new Date("2026-12-01T00:00:00Z") },
      now,
    ),
    { active: true, reason: "PAID_PERIOD_REMAINING" },
  );
  assert.deepEqual(
    resolveSubscriptionDisplay(
      { ...base, currentPeriodEndsAt: new Date("2026-11-01T00:00:00Z") },
      now,
    ),
    { active: false, reason: "PAID_PERIOD_ENDED" },
  );
});

test("display never reports a missing entitlement", () => {
  for (const status of ["ACTIVE", "CANCELED", "PAST_DUE", "PAUSED", "OVERRIDDEN"]) {
    const access = resolveSubscriptionDisplay({ status, currentPeriodEndsAt: null });
    assert.notEqual(access.reason, "ENTITLEMENT_MISSING");
  }
});
