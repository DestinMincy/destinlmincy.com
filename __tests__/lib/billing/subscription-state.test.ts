import assert from "node:assert/strict";
import test from "node:test";

import {
  clientCancelRoute,
  formatSubscriptionPrice,
  parseSubscriptionAmount,
  periodEndFromStripe,
  recordFieldsFromStripe,
  recordStatusForStripe,
  resolveSubscriptionDisplay,
  subscriptionPeriodLine,
  type StripeSubscriptionLike,
} from "@/lib/billing/subscription-state";

test("the admin period line names the state and the business-zone day", () => {
  // 02:00 UTC on Nov 14 is still Nov 13 in New York.
  const at = new Date("2026-11-14T02:00:00Z");
  const line = (status: string, cancelAtPeriodEnd = false) =>
    subscriptionPeriodLine({ status, cancelAtPeriodEnd, currentPeriodEndsAt: at });
  assert.equal(line("ACTIVE"), "Renews Nov 13");
  assert.equal(line("ACTIVE", true), "Ends Nov 13");
  assert.equal(line("OVERRIDDEN", true), "Ends Nov 13");
  assert.equal(line("CANCELED", true), "Ended Nov 13");
  assert.equal(line("PAST_DUE"), "Period ends Nov 13");
  assert.equal(
    subscriptionPeriodLine({ status: "ACTIVE", cancelAtPeriodEnd: false, currentPeriodEndsAt: null }),
    null,
  );
});

const NOW = new Date("2026-11-26T12:00:00Z");
const FUTURE = new Date("2026-12-26T12:00:00Z");
const PAST = new Date("2026-10-26T12:00:00Z");

function stripeSub(overrides: Partial<StripeSubscriptionLike> = {}): StripeSubscriptionLike {
  return {
    id: "sub_1",
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    items: { data: [{ current_period_end: 1_800_000_000 }] },
    metadata: null,
    ...overrides,
  };
}

test("maps every Stripe status onto a record status", () => {
  assert.equal(recordStatusForStripe("active"), "ACTIVE");
  assert.equal(recordStatusForStripe("trialing"), "ACTIVE");
  assert.equal(recordStatusForStripe("past_due"), "PAST_DUE");
  assert.equal(recordStatusForStripe("unpaid"), "PAST_DUE");
  assert.equal(recordStatusForStripe("paused"), "PAUSED");
  assert.equal(recordStatusForStripe("canceled"), "CANCELED");
  assert.equal(recordStatusForStripe("incomplete_expired"), "CANCELED");
  assert.equal(recordStatusForStripe("incomplete"), "AWAITING_PAYMENT");
});

test("an unknown future Stripe status never reads as paid", () => {
  assert.equal(recordStatusForStripe("something_new"), "AWAITING_PAYMENT");
});

test("the period end is the latest item period end (API 2026-11-18 keeps it on items)", () => {
  const sub = stripeSub({
    items: { data: [{ current_period_end: 1_800_000_000 }, { current_period_end: 1_800_086_400 }] },
  });
  assert.equal(periodEndFromStripe(sub)?.getTime(), 1_800_086_400_000);
  assert.equal(periodEndFromStripe(stripeSub({ items: { data: [] } })), null);
});

test("cancel at period end, or a set cancel_at, reads as canceling", () => {
  assert.equal(recordFieldsFromStripe(stripeSub()).cancelAtPeriodEnd, false);
  assert.equal(recordFieldsFromStripe(stripeSub({ cancel_at_period_end: true })).cancelAtPeriodEnd, true);
  assert.equal(recordFieldsFromStripe(stripeSub({ cancel_at: 1_800_000_000 })).cancelAtPeriodEnd, true);
});

test("display: awaiting payment, active, ending and the paid-period grace rule", () => {
  assert.deepEqual(resolveSubscriptionDisplay({ status: "AWAITING_PAYMENT", currentPeriodEndsAt: null }, NOW), {
    active: false,
    reason: "AWAITING_PAYMENT",
  });
  assert.equal(resolveSubscriptionDisplay({ status: "ACTIVE", currentPeriodEndsAt: FUTURE }, NOW).reason, "ACTIVE");
  assert.equal(
    resolveSubscriptionDisplay({ status: "ACTIVE", currentPeriodEndsAt: FUTURE, cancelAtPeriodEnd: true }, NOW).reason,
    "ENDING",
  );
  assert.deepEqual(resolveSubscriptionDisplay({ status: "CANCELED", currentPeriodEndsAt: FUTURE }, NOW), {
    active: true,
    reason: "PAID_PERIOD_REMAINING",
  });
  assert.deepEqual(resolveSubscriptionDisplay({ status: "CANCELED", currentPeriodEndsAt: PAST }, NOW), {
    active: false,
    reason: "PAID_PERIOD_ENDED",
  });
  assert.equal(resolveSubscriptionDisplay({ status: "CANCELED", currentPeriodEndsAt: null }, NOW).active, false);
  assert.equal(resolveSubscriptionDisplay({ status: "OVERRIDDEN", currentPeriodEndsAt: PAST }, NOW).active, true);
  assert.equal(resolveSubscriptionDisplay({ status: "PAST_DUE", currentPeriodEndsAt: FUTURE }, NOW).active, false);
});

test("amount input accepts dollars and cents and refuses anything else", () => {
  assert.equal(parseSubscriptionAmount("45"), 4500);
  assert.equal(parseSubscriptionAmount("45.5"), 4550);
  assert.equal(parseSubscriptionAmount("$1,200.05"), 120005);
  assert.equal(parseSubscriptionAmount(" 0.99 "), 99);
  for (const bad of ["", "0", "0.00", "-5", "4.555", "abc", "45 dollars", "1e3", "12345678"]) {
    assert.equal(parseSubscriptionAmount(bad), null, bad);
  }
});

test("amounts stop at Stripe's $999,999.99 maximum", () => {
  assert.equal(parseSubscriptionAmount("999,999.99"), 99_999_999);
  assert.equal(parseSubscriptionAmount("1000000"), null);
  assert.equal(parseSubscriptionAmount("1,000,000.00"), null);
});

test("a legacy override canceled by the client reads as ending, then ended", () => {
  const overridden = { status: "OVERRIDDEN", cancelAtPeriodEnd: true };
  assert.deepEqual(resolveSubscriptionDisplay({ ...overridden, currentPeriodEndsAt: FUTURE }, NOW), {
    active: true,
    reason: "ENDING",
  });
  assert.deepEqual(resolveSubscriptionDisplay({ ...overridden, currentPeriodEndsAt: null }, NOW), {
    active: true,
    reason: "ENDING",
  });
  assert.deepEqual(resolveSubscriptionDisplay({ ...overridden, currentPeriodEndsAt: PAST }, NOW), {
    active: false,
    reason: "PAID_PERIOD_ENDED",
  });
  assert.deepEqual(
    resolveSubscriptionDisplay(
      { status: "OVERRIDDEN", cancelAtPeriodEnd: false, currentPeriodEndsAt: PAST },
      NOW,
    ),
    { active: true, reason: "ADMIN_OVERRIDE" },
  );
});

test("price reads as amount a month or a year, and is empty for a legacy record", () => {
  assert.equal(formatSubscriptionPrice({ amountCents: 4500, currency: "USD", billingInterval: "MONTH" }), "$45.00 a month");
  assert.equal(formatSubscriptionPrice({ amountCents: 120000, currency: "USD", billingInterval: "YEAR" }), "$1,200.00 a year");
  assert.equal(formatSubscriptionPrice({ amountCents: null, currency: "USD", billingInterval: null }), null);
});

test("a client can cancel anything running; Stripe ones through Stripe, hand-billed ones directly", () => {
  const legacy = { amountCents: null, stripeSubscriptionId: null, cancelAtPeriodEnd: false };
  const stripe = { amountCents: 4500, stripeSubscriptionId: "sub_1", cancelAtPeriodEnd: false };
  for (const status of ["ACTIVE", "PAST_DUE", "PAUSED", "OVERRIDDEN"]) {
    assert.equal(clientCancelRoute({ ...legacy, status }), "direct", status);
  }
  for (const status of ["ACTIVE", "PAST_DUE", "PAUSED"]) {
    assert.equal(clientCancelRoute({ ...stripe, status }), "stripe", status);
  }
  // Nothing to cancel: already ending, already canceled, or not set up yet.
  assert.equal(clientCancelRoute({ ...stripe, status: "ACTIVE", cancelAtPeriodEnd: true }), null);
  assert.equal(clientCancelRoute({ ...legacy, status: "CANCELED" }), null);
  assert.equal(
    clientCancelRoute({ amountCents: 4500, stripeSubscriptionId: null, cancelAtPeriodEnd: false, status: "AWAITING_PAYMENT" }),
    null,
  );
});

test("a hand-billed subscription canceled by the client ends when its paid period does", () => {
  const ending = { status: "ACTIVE", cancelAtPeriodEnd: true };
  assert.equal(resolveSubscriptionDisplay({ ...ending, currentPeriodEndsAt: FUTURE }, NOW).reason, "ENDING");
  assert.deepEqual(resolveSubscriptionDisplay({ ...ending, currentPeriodEndsAt: PAST }, NOW), {
    active: false,
    reason: "PAID_PERIOD_ENDED",
  });
  // No period recorded: it keeps reading as ending until the admin closes it.
  assert.equal(resolveSubscriptionDisplay({ ...ending, currentPeriodEndsAt: null }, NOW).reason, "ENDING");
});
