import assert from "node:assert/strict";
import test, { afterEach, before, beforeEach, mock } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

/**
 * Email notifications (Unit 17 R9): `sendEmail` and the event functions, with
 * Prisma and the SES client stubbed. Covers who gets the email (ACTIVE client
 * users only), the unconfigured skip, a failed send that never throws, and
 * the state checks that keep an event from firing on an ordinary save.
 */
interface SentCommand {
  input: {
    FromEmailAddress: string;
    Destination: { ToAddresses: string[] };
    ReplyToAddresses?: string[];
    Content: { Simple: { Subject: { Data: string }; Body: { Text: { Data: string }; Html: { Data: string } } } };
  };
}
const sesSend = mock.fn<(command: SentCommand) => Promise<unknown>>(async () => ({}));
class SESv2Client {
  constructor(public config: unknown) {}
  send(command: SentCommand) {
    return sesSend(command);
  }
}
class SendEmailCommand {
  constructor(public input: SentCommand["input"]) {}
}

const clientUser = prismaModel("findMany");
const milestone = prismaModel("findFirst");
const paymentGate = prismaModel("findFirst");
const contract = prismaModel("findFirst");

neutraliseServerOnly();
mockPackage("@aws-sdk/client-sesv2", { SESv2Client, SendEmailCommand });
mock.module("@/lib/db/client", {
  namedExports: { prisma: { clientUser, milestone, paymentGate, contract } },
});

type Send = typeof import("@/lib/notifications/send");
type Events = typeof import("@/lib/notifications/events");
let sendEmail: Send["sendEmail"];
let events: Events;

const ENV_KEYS = ["NOTIFY_FROM_EMAIL", "NOTIFY_ADMIN_EMAIL", "AWS_REGION", "NEXT_PUBLIC_APP_URL"];
const savedEnv: Record<string, string | undefined> = {};

before(async () => {
  ({ sendEmail } = await import("@/lib/notifications/send"));
  events = await import("@/lib/notifications/events");
});

beforeEach(() => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  process.env.NOTIFY_FROM_EMAIL = "notifications@example.com";
  process.env.NOTIFY_ADMIN_EMAIL = "destin@example.com";
  process.env.AWS_REGION = "us-east-1";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com/";

  resetModels(clientUser, milestone, paymentGate, contract);
  sesSend.mock.resetCalls();
  sesSend.mock.mockImplementation(async () => ({}));
  clientUser.findMany.mock.mockImplementation(async () => [
    { email: "sam@laurel.example", name: "Sam Ridley" },
  ]);
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const info = mock.method(console, "info", () => undefined);
  const error = mock.method(console, "error", () => undefined);
  try {
    return await run();
  } finally {
    info.mock.restore();
    error.mock.restore();
  }
}

function sent(call = 0): SentCommand["input"] {
  const command = sesSend.mock.calls[call]?.arguments[0];
  assert.ok(command, `expected SES send #${call + 1}`);
  return command.input;
}

// ── sendEmail ────────────────────────────────────────────────────────────────

test("sendEmail puts a subject typed with line breaks on one line", async () => {
  await sendEmail({ to: "sam@laurel.example", subject: "Deposit\r\nBcc: x@evil.example", text: "t", html: "<p>t</p>" });
  assert.equal(sent().Content.Simple.Subject.Data, "Deposit Bcc: x@evil.example");
});

test("sendEmail sends text and HTML from NOTIFY_FROM_EMAIL to one recipient", async () => {
  const result = await sendEmail({
    to: "sam@laurel.example",
    subject: "Hello",
    text: "Plain",
    html: "<p>Plain</p>",
    replyTo: "destin@example.com",
  });

  assert.deepEqual(result, { status: "sent" });
  const input = sent();
  assert.equal(input.FromEmailAddress, "notifications@example.com");
  assert.deepEqual(input.Destination.ToAddresses, ["sam@laurel.example"]);
  assert.deepEqual(input.ReplyToAddresses, ["destin@example.com"]);
  assert.equal(input.Content.Simple.Body.Text.Data, "Plain");
  assert.equal(input.Content.Simple.Body.Html.Data, "<p>Plain</p>");
});

test("sendEmail is skipped, with one log line, when NOTIFY_FROM_EMAIL or AWS_REGION is unset", async () => {
  for (const unset of ["NOTIFY_FROM_EMAIL", "AWS_REGION"]) {
    process.env.NOTIFY_FROM_EMAIL = "notifications@example.com";
    process.env.AWS_REGION = "us-east-1";
    delete process.env[unset];
    const info = mock.method(console, "info", () => undefined);
    try {
      const result = await sendEmail({ to: "a@b.example", subject: "S", text: "t", html: "h" });
      assert.deepEqual(result, { status: "skipped" }, unset);
      assert.equal(info.mock.callCount(), 1, unset);
    } finally {
      info.mock.restore();
    }
  }
  assert.equal(sesSend.mock.callCount(), 0);
});

test("a failed SES send is logged (message only) and returned, never thrown", async () => {
  sesSend.mock.mockImplementation(async () => {
    throw new Error("MessageRejected: Email address is not verified.");
  });
  const error = mock.method(console, "error", () => undefined);
  try {
    const result = await sendEmail({ to: "a@b.example", subject: "S", text: "t", html: "h" });
    assert.deepEqual(result, { status: "failed" });
    assert.equal(error.mock.callCount(), 1);
    assert.deepEqual(error.mock.calls[0]?.arguments, [
      "Failed to send a notification email",
      "MessageRejected: Email address is not verified.",
    ]);
  } finally {
    error.mock.restore();
  }
});

// ── Recipients ───────────────────────────────────────────────────────────────

test("client recipients are ACTIVE client users only, one email each", async () => {
  clientUser.findMany.mock.mockImplementation(async () => [
    { email: "sam@laurel.example", name: "Sam Ridley" },
    { email: "SAM@laurel.example", name: "Sam again" },
    { email: "jo@laurel.example", name: null },
  ]);

  const recipients = await events.clientRecipients("rel-1");

  assert.deepEqual(argsOf(clientUser.findMany).where, {
    clientRelationshipId: "rel-1",
    status: "ACTIVE",
  });
  assert.deepEqual(recipients, [
    { email: "sam@laurel.example", name: "Sam Ridley" },
    { email: "jo@laurel.example", name: null },
  ]);
});

test("an invited-only relationship gets no email", async () => {
  // The database filter drops INVITED and REMOVED users, so nothing comes back.
  clientUser.findMany.mock.mockImplementation(async () => []);
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    label: "Deposit",
    amount: "1800",
    currency: "USD",
    dueDate: null,
  }));

  const result = await events.notifyPaymentRequested("rel-1", "gate-1");

  assert.deepEqual(result, { status: "no-recipients" });
  assert.equal(sesSend.mock.callCount(), 0);
});

// ── Client events ────────────────────────────────────────────────────────────

test("milestone ready: only a milestone this write put into review is announced", async () => {
  const since = new Date("2026-11-23T10:00:00.000Z");
  milestone.findFirst.mock.mockImplementation(async () => ({
    id: "ms-1",
    title: "Order dashboard",
    projectId: "proj-1",
    project: { name: "Order system" },
  }));

  const result = await events.notifyMilestoneReadyForReview("rel-1", "ms-1", since);

  assert.deepEqual(result, { status: "sent", sent: 1 });
  assert.deepEqual(argsOf(milestone.findFirst).where, {
    id: "ms-1",
    clientRelationshipId: "rel-1",
    status: "READY_FOR_REVIEW",
    approvalRequired: true,
    readyForReviewAt: { gte: since },
  });
  const input = sent();
  assert.equal(input.Content.Simple.Subject.Data, "Ready for your review: Order dashboard");
  const text = input.Content.Simple.Body.Text.Data;
  assert.match(text, /^Hi Sam,/);
  assert.match(text, /https:\/\/app\.example\.com\/portal\/projects\/proj-1/);
  assert.deepEqual(input.ReplyToAddresses, ["destin@example.com"]);
});

test("milestone ready: a save that did not enter review sends nothing", async () => {
  // The query found no milestone that entered review since the write began.
  milestone.findFirst.mock.mockImplementation(async () => null);

  const result = await events.notifyMilestoneReadyForReview("rel-1", "ms-1", new Date());

  assert.deepEqual(result, { status: "not-applicable" });
  assert.equal(clientUser.findMany.mock.callCount(), 0);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("payment requested: only an ATTACHED gate with a Stripe link, linking to the portal", async () => {
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    label: "Deposit",
    amount: "1800",
    currency: "USD",
    dueDate: new Date("2026-11-09T00:00:00.000Z"),
  }));

  await events.notifyPaymentRequested("rel-1", "gate-1");

  assert.deepEqual(argsOf(paymentGate.findFirst).where, {
    id: "gate-1",
    clientRelationshipId: "rel-1",
    status: "ATTACHED",
    stripeUrl: { not: null },
  });
  const input = sent();
  assert.equal(input.Content.Simple.Subject.Data, "Invoice ready: Deposit");
  assert.match(input.Content.Simple.Body.Text.Data, /Deposit \(\$1,800\.00, due Nov 9\)/);
  assert.match(input.Content.Simple.Body.Text.Data, /https:\/\/app\.example\.com\/portal\/payments/);
});

test("approval switched on in review: the same email, tied to that review cycle", async () => {
  const cycle = new Date("2026-11-20T09:00:00.000Z");
  milestone.findFirst.mock.mockImplementation(async () => ({
    id: "ms-1",
    title: "Order dashboard",
    projectId: "proj-1",
    project: { name: "Order system" },
  }));

  const result = await events.notifyMilestoneApprovalSwitchedOn("rel-1", "ms-1", cycle);

  assert.deepEqual(result, { status: "sent", sent: 1 });
  // Still in review and needing approval, in the cycle the write saw, and
  // not nudged since (a nudge already emailed the client).
  assert.deepEqual(argsOf(milestone.findFirst).where, {
    id: "ms-1",
    clientRelationshipId: "rel-1",
    status: "READY_FOR_REVIEW",
    approvalRequired: true,
    readyForReviewAt: cycle,
    reminderCount: 0,
  });
  const input = sent();
  assert.equal(input.Content.Simple.Subject.Data, "Ready for your review: Order dashboard");
  assert.match(input.Content.Simple.Body.Text.Data, /is ready for your review/);
});

test("approval switched on in review: a milestone that moved on gets nothing", async () => {
  // Left review, started a new cycle, switched back off, or was nudged.
  milestone.findFirst.mock.mockImplementation(async () => null);

  const result = await events.notifyMilestoneApprovalSwitchedOn("rel-1", "ms-1", null);

  assert.deepEqual(result, { status: "not-applicable" });
  assert.equal(argsOf(milestone.findFirst).where.readyForReviewAt, null);
  assert.equal(clientUser.findMany.mock.callCount(), 0);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("contract sent: only the signer is emailed, and pointed to the portal Contracts page", async () => {
  clientUser.findMany.mock.mockImplementation(async () => [
    { email: "jo@laurel.example", name: "Jo Park" },
    { email: "sam@laurel.example", name: "Sam Ridley" },
    { email: "lee@laurel.example", name: null },
  ]);
  contract.findFirst.mock.mockImplementation(async () => ({
    // Stored as typed by the admin; the portal compares it ignoring case.
    signerEmail: " Sam@Laurel.example ",
    title: "Service agreement",
  }));

  const result = await events.notifyContractSent("rel-1", "c-1");

  assert.deepEqual(result, { status: "sent", sent: 1 });
  assert.deepEqual(argsOf(contract.findFirst).where, {
    id: "c-1",
    clientRelationshipId: "rel-1",
    status: "SENT_FOR_SIGNING",
  });
  assert.equal(argsOf(contract.findFirst).select.signerEmail, true);
  assert.equal(sesSend.mock.callCount(), 1);
  const input = sent();
  assert.deepEqual(input.Destination.ToAddresses, ["sam@laurel.example"]);
  assert.equal(input.Content.Simple.Subject.Data, "Ready to sign: Service agreement");
  assert.match(input.Content.Simple.Body.Text.Data, /^Hi Sam,/);
  assert.match(input.Content.Simple.Body.Text.Data, /\/portal\/contracts/);
});

test("contract sent: no signer email sends nothing and logs one line", async () => {
  for (const signerEmail of [null, "   "]) {
    contract.findFirst.mock.mockImplementation(async () => ({
      signerEmail,
      templateVersion: { contractTemplate: { name: "Service agreement" } },
    }));
    const info = mock.method(console, "info", () => undefined);
    try {
      const result = await events.notifyContractSent("rel-1", "c-1");
      assert.deepEqual(result, { status: "no-recipients" });
      assert.equal(info.mock.callCount(), 1);
      assert.deepEqual(info.mock.calls[0]?.arguments, [
        "The contract has no signer email, skipped: contract sent for signature",
      ]);
    } finally {
      info.mock.restore();
    }
  }
  assert.equal(clientUser.findMany.mock.callCount(), 0);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("contract sent: a signer who is not an active client user gets nothing", async () => {
  // The portal lets only an ACTIVE member with the signer email sign, and
  // INVITED users get no email. The other active user must not get it either.
  clientUser.findMany.mock.mockImplementation(async () => [
    { email: "jo@laurel.example", name: "Jo Park" },
  ]);
  contract.findFirst.mock.mockImplementation(async () => ({
    signerEmail: "sam@laurel.example",
    title: "Service agreement",
  }));

  const result = await quietly(() => events.notifyContractSent("rel-1", "c-1"));

  assert.deepEqual(result, { status: "no-recipients" });
  assert.equal(sesSend.mock.callCount(), 0);
});

test("client events are skipped before any query when SES is not configured", async () => {
  delete process.env.NOTIFY_FROM_EMAIL;

  const results = await quietly(() =>
    Promise.all([
      events.notifyMilestoneReadyForReview("rel-1", "ms-1", new Date()),
      events.notifyPaymentRequested("rel-1", "gate-1"),
      events.notifyContractSent("rel-1", "c-1"),
      events.notifyMilestoneApprovalSwitchedOn("rel-1", "ms-1", new Date()),
    ]),
  );

  for (const result of results) assert.deepEqual(result, { status: "skipped" });
  for (const op of [milestone.findFirst, paymentGate.findFirst, contract.findFirst, clientUser.findMany]) {
    assert.equal(op.mock.callCount(), 0);
  }
  assert.equal(sesSend.mock.callCount(), 0);
});

// ── Admin events ─────────────────────────────────────────────────────────────

test("changes requested: the admin gets the client's note, HTML-escaped", async () => {
  milestone.findFirst.mock.mockImplementation(async () => ({
    id: "ms-1",
    title: "Order dashboard",
    projectId: "proj-1",
    project: { name: "Order system" },
    clientRelationship: { name: "Laurel Bakery" },
  }));

  const result = await events.notifyAdminOfMilestoneDecision("rel-1", "ms-1", {
    action: "CHANGES_REQUESTED",
    actorName: "Sam Ridley",
    note: "Make the <b>logo</b> bigger",
  });

  assert.deepEqual(result, { status: "sent", sent: 1 });
  assert.equal(clientUser.findMany.mock.callCount(), 0);
  const input = sent();
  assert.deepEqual(input.Destination.ToAddresses, ["destin@example.com"]);
  assert.equal(
    input.Content.Simple.Subject.Data,
    "Changes requested: Order dashboard (Laurel Bakery)",
  );
  assert.match(input.Content.Simple.Body.Text.Data, /Make the <b>logo<\/b> bigger/);
  assert.match(input.Content.Simple.Body.Html.Data, /Make the &lt;b&gt;logo&lt;\/b&gt; bigger/);
  assert.match(
    input.Content.Simple.Body.Text.Data,
    /\/admin\/relationships\/rel-1\/projects\/proj-1\/milestones\/ms-1/,
  );
});

test("admin emails are skipped while NOTIFY_ADMIN_EMAIL is unset", async () => {
  delete process.env.NOTIFY_ADMIN_EMAIL;

  const result = await quietly(() =>
    events.notifyAdminOfMilestoneDecision("rel-1", "ms-1", {
      action: "APPROVED",
      actorName: "Sam Ridley",
    }),
  );

  assert.deepEqual(result, { status: "skipped" });
  assert.equal(milestone.findFirst.mock.callCount(), 0);
  assert.equal(sesSend.mock.callCount(), 0);
});

test("email copy has no em or en dashes", async () => {
  milestone.findFirst.mock.mockImplementation(async () => ({
    id: "ms-1",
    title: "Order dashboard",
    projectId: "proj-1",
    project: { name: "Order system" },
    clientRelationship: { name: "Laurel Bakery" },
  }));
  paymentGate.findFirst.mock.mockImplementation(async () => ({
    label: "Deposit",
    amount: null,
    currency: "USD",
    dueDate: null,
  }));
  contract.findFirst.mock.mockImplementation(async () => ({
    signerEmail: "sam@laurel.example",
    templateVersion: null,
  }));

  await events.notifyMilestoneReadyForReview("rel-1", "ms-1", new Date(0));
  await events.notifyPaymentRequested("rel-1", "gate-1");
  await events.notifyContractSent("rel-1", "c-1");
  await events.notifyAdminOfMilestoneDecision("rel-1", "ms-1", { action: "APPROVED", actorName: null });
  await events.sendMilestoneReviewEmails(
    "rel-1",
    { id: "ms-1", title: "Order dashboard", projectId: "proj-1", project: { name: "Order system" } },
    "reminder",
  );
  await events.sendPaymentEmails(
    "rel-1",
    { label: "Deposit", amount: "10", currency: "USD", dueDate: null },
    "reminder",
  );

  assert.equal(sesSend.mock.callCount(), 6);
  for (let i = 0; i < 6; i += 1) {
    const input = sent(i);
    const all = `${input.Content.Simple.Subject.Data}\n${input.Content.Simple.Body.Text.Data}\n${input.Content.Simple.Body.Html.Data}`;
    assert.doesNotMatch(all, /[–—]/, input.Content.Simple.Subject.Data);
  }
});
