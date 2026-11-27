import { formatCalendarDate } from "@/lib/dates/calendar";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";
import { site } from "@/lib/site";

import type { EmailMessage } from "./send";
import { logNotificationSkipped, notificationConfig, sendEmail } from "./send";

/**
 * The notification emails the boards promise (Unit 17 R9). One function per
 * event; each loads what it needs, builds a short plain-text email plus a
 * minimal HTML version, and sends it through `sendEmail`. No tracking pixels,
 * no tracked links: every link is a plain URL on `NEXT_PUBLIC_APP_URL`.
 *
 * Client events go to the relationship's ACTIVE client users (INVITED and
 * REMOVED users get nothing); the contract email goes only to the one of them
 * who is the contract's signer. Admin events go to `NOTIFY_ADMIN_EMAIL` and
 * are skipped while it is unset.
 *
 * Every event re-reads the row and checks the state it announces, so a late
 * or repeated call cannot send an email about something that is no longer
 * true. The callers decide which transition fired; see `dispatch.ts`.
 */

export interface Recipient {
  email: string;
  name: string | null;
}

export type DeliveryResult =
  /** At least one email went out. */
  | { status: "sent"; sent: number }
  /** SES or the admin address is not configured. Nothing was sent. */
  | { status: "skipped" }
  /** Every send failed. */
  | { status: "failed" }
  /** Nobody to email (no active client user). */
  | { status: "no-recipients" }
  /** The row is no longer in the state this event announces. */
  | { status: "not-applicable" };

// ── Shared pieces ────────────────────────────────────────────────────────────

function appUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL?.trim() || site.url).replace(/\/+$/, "");
  return `${base}${path}`;
}

function adminEmail(): string | null {
  return process.env.NOTIFY_ADMIN_EMAIL?.trim() || null;
}

/** Client users who can sign in: ACTIVE only, one email each. */
export async function clientRecipients(clientRelationshipId: string): Promise<Recipient[]> {
  const users = await prisma.clientUser.findMany({
    where: { clientRelationshipId, status: "ACTIVE" },
    select: { email: true, name: true },
    orderBy: { createdAt: "asc" },
  });
  const seen = new Set<string>();
  const recipients: Recipient[] = [];
  for (const user of users) {
    const email = user.email.trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    recipients.push({ email, name: user.name });
  }
  return recipients;
}

function firstName(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface EmailParts {
  greeting: string | null;
  paragraphs: string[];
  /** A client's own words, shown as a quote (change requests). */
  quote?: string | null;
  link: { label: string; url: string };
  signOff: string | null;
}

/** Plain text first; the HTML part carries the same words and nothing else. */
export function composeEmail(parts: EmailParts): { text: string; html: string } {
  const textBlocks = [
    ...(parts.greeting ? [parts.greeting] : []),
    ...parts.paragraphs,
    ...(parts.quote ? [parts.quote] : []),
    `${parts.link.label}: ${parts.link.url}`,
    ...(parts.signOff ? [parts.signOff] : []),
  ];

  const htmlBlocks = [
    ...(parts.greeting ? [`<p>${escapeHtml(parts.greeting)}</p>`] : []),
    ...parts.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`),
    ...(parts.quote
      ? [
          `<blockquote style="margin: 0 0 16px; padding-left: 12px; border-left: 3px solid #999999; white-space: pre-wrap;">${escapeHtml(parts.quote)}</blockquote>`,
        ]
      : []),
    `<p><a href="${escapeHtml(parts.link.url)}">${escapeHtml(parts.link.label)}</a></p>`,
    ...(parts.signOff ? [`<p>${escapeHtml(parts.signOff)}</p>`] : []),
  ];

  return {
    text: `${textBlocks.join("\n\n")}\n`,
    html: `<!doctype html><html><body style="font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 1.5;">${htmlBlocks.join("")}</body></html>`,
  };
}

function greet(recipient: Recipient): string {
  const name = firstName(recipient.name);
  return name ? `Hi ${name},` : "Hi,";
}

/** Sends one email per recipient. "sent" when at least one went out. */
async function deliver(
  recipients: Recipient[],
  build: (recipient: Recipient) => Omit<EmailMessage, "to">,
): Promise<DeliveryResult> {
  if (recipients.length === 0) return { status: "no-recipients" };
  let sent = 0;
  let skipped = 0;
  for (const recipient of recipients) {
    const result = await sendEmail({ to: recipient.email, ...build(recipient) });
    if (result.status === "sent") sent += 1;
    if (result.status === "skipped") skipped += 1;
  }
  if (sent > 0) return { status: "sent", sent };
  return skipped === recipients.length ? { status: "skipped" } : { status: "failed" };
}

/** Client emails: off without SES, and nobody to send to is not an error. */
async function deliverToClients(
  clientRelationshipId: string,
  build: (recipient: Recipient) => Omit<EmailMessage, "to">,
): Promise<DeliveryResult> {
  const recipients = await clientRecipients(clientRelationshipId);
  return deliver(recipients, build);
}

function skippedUnlessConfigured(what: string): DeliveryResult | null {
  if (notificationConfig()) return null;
  logNotificationSkipped(what);
  return { status: "skipped" };
}

// ── Client: milestone ready for review ──────────────────────────────────────

export interface MilestoneEmailFields {
  id: string;
  title: string;
  projectId: string;
  project: { name: string };
}

const MILESTONE_EMAIL_SELECT = {
  id: true,
  title: true,
  projectId: true,
  project: { select: { name: true } },
} as const satisfies Prisma.MilestoneSelect;

export function milestoneReviewEmail(
  milestone: MilestoneEmailFields,
  recipient: Recipient,
  kind: "ready" | "reminder",
): Omit<EmailMessage, "to"> {
  const title = `“${milestone.title}”`;
  const body = composeEmail({
    greeting: greet(recipient),
    paragraphs:
      kind === "ready"
        ? [
            `${title} on ${milestone.project.name} is ready for your review. Take a look, then approve it or tell me what to change.`,
          ]
        : [
            `A quick reminder: ${title} on ${milestone.project.name} is still waiting for your review. Approve it or tell me what to change.`,
          ],
    link: { label: "Review it here", url: appUrl(`/portal/projects/${milestone.projectId}`) },
    signOff: "Destin",
  });
  return {
    subject:
      kind === "ready"
        ? `Ready for your review: ${milestone.title}`
        : `Reminder: ${milestone.title} is waiting for your review`,
    ...body,
    replyTo: adminEmail(),
  };
}

/** Sends the review email (or the nudge) to the relationship's client users. */
export async function sendMilestoneReviewEmails(
  clientRelationshipId: string,
  milestone: MilestoneEmailFields,
  kind: "ready" | "reminder",
): Promise<DeliveryResult> {
  return deliverToClients(clientRelationshipId, (recipient) =>
    milestoneReviewEmail(milestone, recipient, kind),
  );
}

/**
 * A milestone that needs approval ENTERED review. `enteredSince` is taken
 * just before the write: only a `readyForReviewAt` written by that write (or
 * later) counts, so saving a milestone that was already in review sends
 * nothing.
 */
export async function notifyMilestoneReadyForReview(
  clientRelationshipId: string,
  milestoneId: string,
  enteredSince: Date,
): Promise<DeliveryResult> {
  const off = skippedUnlessConfigured("milestone ready for review");
  if (off) return off;

  const milestone = await prisma.milestone.findFirst({
    where: {
      id: milestoneId,
      clientRelationshipId,
      status: "READY_FOR_REVIEW",
      approvalRequired: true,
      readyForReviewAt: { gte: enteredSince },
    },
    select: MILESTONE_EMAIL_SELECT,
  });
  if (!milestone) return { status: "not-applicable" };
  return sendMilestoneReviewEmails(clientRelationshipId, milestone, "ready");
}

/**
 * "Approval required" was switched ON for a milestone already in review, so
 * this save is what asks the client. Same email as entering review.
 * `reviewCycle` is the cycle's `readyForReviewAt` as the write read it: a
 * milestone that has since left review, started a new cycle (which sends its
 * own email) or been nudged gets nothing.
 */
export async function notifyMilestoneApprovalSwitchedOn(
  clientRelationshipId: string,
  milestoneId: string,
  reviewCycle: Date | null,
): Promise<DeliveryResult> {
  const off = skippedUnlessConfigured("milestone ready for review");
  if (off) return off;

  const milestone = await prisma.milestone.findFirst({
    where: {
      id: milestoneId,
      clientRelationshipId,
      status: "READY_FOR_REVIEW",
      approvalRequired: true,
      readyForReviewAt: reviewCycle,
      reminderCount: 0,
    },
    select: MILESTONE_EMAIL_SELECT,
  });
  if (!milestone) return { status: "not-applicable" };
  return sendMilestoneReviewEmails(clientRelationshipId, milestone, "ready");
}

// ── Client: payment requested ───────────────────────────────────────────────

export interface GateEmailFields {
  label: string;
  amount: { toString(): string } | null;
  currency: string;
  dueDate: Date | null;
}

const GATE_EMAIL_SELECT = {
  label: true,
  amount: true,
  currency: true,
  dueDate: true,
} as const satisfies Prisma.PaymentGateSelect;

export function paymentEmail(
  gate: GateEmailFields,
  recipient: Recipient,
  kind: "request" | "reminder",
): Omit<EmailMessage, "to"> {
  const amount = formatPaymentGateAmount(gate.amount, gate.currency);
  const due = gate.dueDate ? `due ${formatCalendarDate(gate.dueDate)}` : null;
  const details = [amount, due].filter(Boolean).join(", ");
  const what = details ? `${gate.label} (${details})` : gate.label;
  const body = composeEmail({
    greeting: greet(recipient),
    paragraphs:
      kind === "request"
        ? [`Your invoice for ${what} is ready. You can pay it from your portal.`]
        : [`A quick reminder: your invoice for ${what} is still open. You can pay it from your portal.`],
    link: { label: "Pay it here", url: appUrl("/portal/payments") },
    signOff: "Destin",
  });
  return {
    subject:
      kind === "request"
        ? `Invoice ready: ${gate.label}`
        : `Reminder: ${gate.label} is still open`,
    ...body,
    replyTo: adminEmail(),
  };
}

export async function sendPaymentEmails(
  clientRelationshipId: string,
  gate: GateEmailFields,
  kind: "request" | "reminder",
): Promise<DeliveryResult> {
  return deliverToClients(clientRelationshipId, (recipient) =>
    paymentEmail(gate, recipient, kind),
  );
}

/** A payment gate became ATTACHED, with a Stripe link, for the first time. */
export async function notifyPaymentRequested(
  clientRelationshipId: string,
  paymentGateId: string,
): Promise<DeliveryResult> {
  const off = skippedUnlessConfigured("payment requested");
  if (off) return off;

  const gate = await prisma.paymentGate.findFirst({
    where: {
      id: paymentGateId,
      clientRelationshipId,
      status: "ATTACHED",
      stripeUrl: { not: null },
    },
    select: GATE_EMAIL_SELECT,
  });
  if (!gate) return { status: "not-applicable" };
  return sendPaymentEmails(clientRelationshipId, gate, "request");
}

// ── Client: contract sent for signature ─────────────────────────────────────

/**
 * A contract went out for signature (first successful DocuSign send).
 * DocuSign emails the signer itself; this one points to the portal.
 *
 * Only the contract's signer gets it, by the same rule the portal uses to
 * decide who may sign (`lib/contracts/signing.ts`): an ACTIVE client user of
 * the relationship whose email is the contract's `signerEmail`. Other client
 * users cannot sign, so they are not told to.
 */
export async function notifyContractSent(
  clientRelationshipId: string,
  contractId: string,
): Promise<DeliveryResult> {
  const off = skippedUnlessConfigured("contract sent for signature");
  if (off) return off;

  const contract = await prisma.contract.findFirst({
    where: { id: contractId, clientRelationshipId, status: "SENT_FOR_SIGNING" },
    select: { signerEmail: true, title: true },
  });
  if (!contract) return { status: "not-applicable" };
  const name = contract.title;

  const signerEmail = contract.signerEmail?.trim();
  if (!signerEmail) {
    console.info("The contract has no signer email, skipped: contract sent for signature");
    return { status: "no-recipients" };
  }
  const signerKey = signerEmail.toLowerCase();
  const signer = (await clientRecipients(clientRelationshipId)).find(
    (recipient) => recipient.email.toLowerCase() === signerKey,
  );
  if (!signer) {
    console.info(
      "The contract's signer is not an active client user, skipped: contract sent for signature",
    );
    return { status: "no-recipients" };
  }

  return deliver([{ email: signerEmail, name: signer.name }], (recipient) => ({
    subject: `Ready to sign: ${name}`,
    ...composeEmail({
      greeting: greet(recipient),
      paragraphs: [
        `Your contract, ${name}, is ready to sign. You can read and sign it in your portal. DocuSign also emails the signer a link.`,
      ],
      link: { label: "Open your contracts", url: appUrl("/portal/contracts") },
      signOff: "Destin",
    }),
    replyTo: adminEmail(),
  }));
}

// ── Admin: the client approved or asked for changes ─────────────────────────

export interface MilestoneDecision {
  action: "APPROVED" | "CHANGES_REQUESTED";
  actorName: string | null;
  note?: string | null;
}

/** "Destin will be notified" (approve) and "Destin sees this right away" (changes). */
export async function notifyAdminOfMilestoneDecision(
  clientRelationshipId: string,
  milestoneId: string,
  decision: MilestoneDecision,
): Promise<DeliveryResult> {
  const off = skippedUnlessConfigured(
    decision.action === "APPROVED" ? "milestone approved" : "changes requested",
  );
  if (off) return off;
  const to = adminEmail();
  if (!to) {
    console.info("NOTIFY_ADMIN_EMAIL is unset, skipped the admin email.");
    return { status: "skipped" };
  }

  const milestone = await prisma.milestone.findFirst({
    where: { id: milestoneId, clientRelationshipId },
    select: {
      ...MILESTONE_EMAIL_SELECT,
      clientRelationship: { select: { name: true } },
    },
  });
  if (!milestone) return { status: "not-applicable" };

  const actor = decision.actorName?.trim() || "The client";
  const client = milestone.clientRelationship.name;
  const where = `${milestone.project.name}, ${client}`;
  const approved = decision.action === "APPROVED";
  const note = decision.note?.trim() || null;

  const message = {
    subject: approved
      ? `Approved: ${milestone.title} (${client})`
      : `Changes requested: ${milestone.title} (${client})`,
    ...composeEmail({
      greeting: null,
      paragraphs: [
        approved
          ? `${actor} approved “${milestone.title}” (${where}).`
          : `${actor} asked for changes on “${milestone.title}” (${where}).${note ? " Their note:" : ""}`,
      ],
      quote: approved ? null : note,
      link: {
        label: "Open the milestone",
        url: appUrl(
          `/admin/relationships/${clientRelationshipId}/projects/${milestone.projectId}/milestones/${milestone.id}`,
        ),
      },
      signOff: null,
    }),
  };
  return deliver([{ email: to, name: null }], () => message);
}

// ── Client: subscription ready to set up (Unit 18) ──────────────────────────

const SUBSCRIPTION_SERVICE_NAMES: Record<string, string> = {
  HOSTING: "hosting",
  MAINTENANCE: "maintenance",
};

/**
 * The admin created a Stripe-billed subscription: the client users are asked
 * to set up payment in the portal. Sent only while it is still Awaiting
 * payment.
 */
export async function notifySubscriptionReady(
  clientRelationshipId: string,
  subscriptionId: string,
): Promise<DeliveryResult> {
  const off = skippedUnlessConfigured("subscription ready to set up");
  if (off) return off;

  const subscription = await prisma.subscriptionReference.findFirst({
    where: {
      id: subscriptionId,
      clientRelationshipId,
      status: "AWAITING_PAYMENT",
      amountCents: { not: null },
    },
    select: {
      serviceType: true,
      amountCents: true,
      currency: true,
      billingInterval: true,
      applicationSite: { select: { name: true } },
      project: { select: { name: true } },
    },
  });
  if (!subscription?.amountCents || !subscription.billingInterval) {
    return { status: "not-applicable" };
  }

  const service = SUBSCRIPTION_SERVICE_NAMES[subscription.serviceType] ?? "service";
  const covers = subscription.applicationSite?.name ?? subscription.project?.name ?? null;
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: subscription.currency || "USD",
  }).format(subscription.amountCents / 100);
  const per = subscription.billingInterval === "YEAR" ? "year" : "month";
  const what = covers ? `${service} for ${covers}` : service;

  return deliverToClients(clientRelationshipId, (recipient) => ({
    subject: `Set up payment for ${what}`,
    ...composeEmail({
      greeting: greet(recipient),
      paragraphs: [
        `Your ${what} is ready: ${amount} a ${per}, charged to your card automatically.`,
        "Set up payment from your portal. You enter your card on Stripe's secure page, and you can update it or see invoices there any time.",
      ],
      link: { label: "Set up payment", url: appUrl("/portal/subscriptions") },
      signOff: "Destin",
    }),
    replyTo: adminEmail(),
  }));
}

// ── Admin: a client canceled a subscription billed by hand ──────────────────

/**
 * A client canceled a legacy subscription (billed by hand, no Stripe side).
 * The admin is told so they stop billing it; it runs to the end of the paid
 * period. Stripe-billed cancellations stop charging on their own.
 */
export async function notifyAdminSubscriptionCanceled(
  clientRelationshipId: string,
  subscriptionId: string,
): Promise<DeliveryResult> {
  const off = skippedUnlessConfigured("subscription canceled by the client");
  if (off) return off;
  const to = adminEmail();
  if (!to) {
    console.info("NOTIFY_ADMIN_EMAIL is unset, skipped the admin email.");
    return { status: "skipped" };
  }

  const subscription = await prisma.subscriptionReference.findFirst({
    where: { id: subscriptionId, clientRelationshipId, cancelAtPeriodEnd: true },
    select: {
      serviceType: true,
      currentPeriodEndsAt: true,
      clientRelationship: { select: { name: true } },
      applicationSite: { select: { name: true } },
      project: { select: { name: true } },
    },
  });
  if (!subscription) return { status: "not-applicable" };

  const service = SUBSCRIPTION_SERVICE_NAMES[subscription.serviceType] ?? "service";
  const covers = subscription.applicationSite?.name ?? subscription.project?.name ?? null;
  const what = covers ? `${service} for ${covers}` : service;
  const client = subscription.clientRelationship.name;
  const until = subscription.currentPeriodEndsAt
    ? `It runs until ${formatCalendarDate(subscription.currentPeriodEndsAt)}, the end of the paid period.`
    : "No paid-period end is recorded, so check when it should stop.";

  return deliver([{ email: to, name: null }], () => ({
    subject: `Canceled: ${what} (${client})`,
    ...composeEmail({
      greeting: null,
      paragraphs: [
        `${client} canceled ${what} from the portal. It is billed by hand, so stop invoicing it.`,
        until,
      ],
      link: {
        label: "Open their subscriptions",
        url: appUrl(`/admin/relationships/${clientRelationshipId}/subscriptions`),
      },
      signOff: null,
    }),
  }));
}
