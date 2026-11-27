import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import type { NextRequest } from "next/server";
import Stripe from "stripe";

/**
 * The Stripe webhook fails closed: no secret, no signature or a bad signature
 * applies nothing. A verified event reaches `handleStripeEvent`, and a sync
 * failure answers 500 so Stripe retries. The signature check is Stripe's own
 * (`webhooks.constructEvent`); only the sync and the event log are stubbed.
 */
const SECRET = "test-webhook-signing-secret";
const stripe = new Stripe("not-a-real-key");

const handleStripeEvent = mock.fn<(s: unknown, e: { type: string }) => Promise<{ status: string }>>(
  async () => ({ status: "synced", recordId: "rec_1" }),
);
const recordIntegrationEvent = mock.fn(async (_event: unknown) => undefined);

mock.module("@/lib/billing/subscriptions", {
  namedExports: { getStripe: () => stripe, handleStripeEvent },
});
mock.module("@/lib/integrations/events", { namedExports: { recordIntegrationEvent } });

type Route = typeof import("@/app/api/webhooks/stripe/route");
let POST: Route["POST"];

before(async () => {
  ({ POST } = await import("@/app/api/webhooks/stripe/route"));
});

beforeEach(() => {
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
  handleStripeEvent.mock.resetCalls();
  recordIntegrationEvent.mock.resetCalls();
  handleStripeEvent.mock.mockImplementation(async () => ({ status: "synced", recordId: "rec_1" }));
});

function eventBody(type = "customer.subscription.updated") {
  return JSON.stringify({ id: "evt_1", object: "event", type, data: { object: { id: "sub_1" } } });
}

function request(body: string, signature?: string): NextRequest {
  const headers = new Headers({ "content-type": "application/json" });
  if (signature) headers.set("stripe-signature", signature);
  return new Request("https://destinlmincy.com/api/webhooks/stripe", {
    method: "POST",
    headers,
    body,
  }) as unknown as NextRequest;
}

function signed(body: string, secret = SECRET): string {
  return stripe.webhooks.generateTestHeaderString({ payload: body, secret });
}

test("without a webhook secret nothing is accepted", async () => {
  delete process.env.STRIPE_WEBHOOK_SECRET;
  const body = eventBody();
  const response = await POST(request(body, signed(body)));
  assert.equal(response.status, 503);
  assert.equal(handleStripeEvent.mock.callCount(), 0);
});

test("a missing or wrong signature is rejected", async () => {
  const body = eventBody();
  assert.equal((await POST(request(body))).status, 400);
  assert.equal((await POST(request(body, signed(body, "a-different-secret")))).status, 400);
  assert.equal(handleStripeEvent.mock.callCount(), 0);
});

test("a body changed after signing is rejected", async () => {
  const body = eventBody();
  const signature = signed(body);
  const response = await POST(request(body.replace("sub_1", "sub_2"), signature));
  assert.equal(response.status, 400);
  assert.equal(handleStripeEvent.mock.callCount(), 0);
});

test("a signed event is synced and logged", async () => {
  const body = eventBody();
  const response = await POST(request(body, signed(body)));
  assert.equal(response.status, 200);
  assert.equal(handleStripeEvent.mock.callCount(), 1);
  assert.equal(handleStripeEvent.mock.calls[0]!.arguments[1].type, "customer.subscription.updated");
  assert.equal(recordIntegrationEvent.mock.callCount(), 1);
});

test("an event the app ignores is acknowledged without a log entry", async () => {
  handleStripeEvent.mock.mockImplementation(async () => ({ status: "ignored" }));
  const body = eventBody("customer.created");
  const response = await POST(request(body, signed(body)));
  assert.equal(response.status, 200);
  assert.equal(recordIntegrationEvent.mock.callCount(), 0);
});

test("an unclaimed subscription is logged; a mismatch is left to the library's own entry", async () => {
  handleStripeEvent.mock.mockImplementation(async () => ({ status: "no-record" }));
  let body = eventBody();
  assert.equal((await POST(request(body, signed(body)))).status, 200);
  assert.equal(recordIntegrationEvent.mock.callCount(), 1);

  recordIntegrationEvent.mock.resetCalls();
  handleStripeEvent.mock.mockImplementation(async () => ({ status: "mismatch", recordId: "rec_1" }));
  body = eventBody("customer.subscription.created");
  assert.equal((await POST(request(body, signed(body)))).status, 200);
  assert.equal(recordIntegrationEvent.mock.callCount(), 0);
});

test("a sync failure answers 500 so Stripe retries", async () => {
  handleStripeEvent.mock.mockImplementation(async () => {
    throw new Error("Stripe is down");
  });
  const body = eventBody();
  const response = await POST(request(body, signed(body)));
  assert.equal(response.status, 500);
});
