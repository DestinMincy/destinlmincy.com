import { auth, currentUser } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { findClientMembershipByClerkUserId } from "@/lib/auth/client-membership";
import {
  formatPaymentGateAmount,
  isPaymentGateOverdue,
} from "@/lib/payment-gates/types";
import { listPortalPaymentRows, type PortalPaymentRow } from "@/lib/portal/queries";

import "@/app/styles/portal-b.css";

export const metadata: Metadata = {
  title: "Payments",
};

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** Table status pill for one gate (P07). */
function statusPill(
  payment: PortalPaymentRow,
  now: Date,
): { label: string; pill: string } {
  switch (payment.status) {
    case "PAID":
      // There is no paidAt; the last update is when the gate was marked paid.
      return {
        label: `Paid ${shortDate.format(payment.updatedAt)}`,
        pill: "pill--ok",
      };
    case "WAIVED":
      return { label: "Waived", pill: "pill--neutral" };
    case "ATTACHED": {
      const overdue = isPaymentGateOverdue(
        { status: "ATTACHED", dueDate: payment.dueDate },
        now,
      );
      return {
        label: payment.dueDate
          ? `Due ${shortDate.format(payment.dueDate)}`
          : "Due now",
        pill: overdue ? "pill--bad" : "pill--gold",
      };
    }
    default:
      return {
        label: payment.dueDate
          ? `Due ${shortDate.format(payment.dueDate)}`
          : "Pending",
        pill: "pill--neutral",
      };
  }
}

/**
 * Sums amounts per currency and formats them. Gates are almost always one
 * currency; a mixed set reads as "$1,000.00 + €200.00" rather than a wrong sum.
 */
function total(payments: PortalPaymentRow[], fallbackCurrency: string): string {
  const sums = new Map<string, number>();
  for (const payment of payments) {
    const value = payment.amount === null ? NaN : Number(payment.amount);
    if (!Number.isFinite(value)) continue;
    sums.set(payment.currency, (sums.get(payment.currency) ?? 0) + value);
  }
  if (sums.size === 0) {
    return formatPaymentGateAmount(0, fallbackCurrency) ?? "0.00";
  }
  return [...sums]
    .map(([currency, sum]) => formatPaymentGateAmount(sum, currency))
    .join(" + ");
}

export default async function PortalPaymentsPage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in?redirect_url=/portal");

  const membership = await findClientMembershipByClerkUserId(userId);
  if (!membership) return null;

  const [payments, user] = await Promise.all([
    listPortalPaymentRows(membership.clientRelationshipId),
    currentUser(),
  ]);
  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const now = new Date();
  const due = payments.filter((p) => p.status === "ATTACHED");
  const currency = payments[0]?.currency ?? "USD";

  return (
    <div className="pay-page">
      <header>
        <h1 className="disp pay-title">Payments</h1>
        <p className="pay-intro">
          All payments run through Stripe.
          {email ? <> Receipts go to {email}.</> : null}
        </p>
      </header>

      {due.map((payment) => {
        if (!payment.payUrl) return null;
        const amount = formatPaymentGateAmount(payment.amount, payment.currency);
        return (
          <section
            key={payment.id}
            className="panel pay-due"
            aria-label={`${payment.label} is due`}
          >
            <div className="pay-due__text">
              <svg
                className="pay-due__hex"
                aria-hidden="true"
                width="16"
                height="18"
                viewBox="0 0 18 20"
              >
                <path d="M9 1 17 5.5 17 14.5 9 19 1 14.5 1 5.5Z" />
              </svg>
              <div>
                <p className="pay-due__title">
                  {payment.label}
                  {amount ? (
                    <>
                      , <span className="tab">{amount}</span>
                    </>
                  ) : null}
                  {payment.dueDate
                    ? `, due ${shortDate.format(payment.dueDate)}`
                    : null}
                </p>
                {payment.releasedByMilestone ? (
                  <p className="lbl pay-due__note">
                    Released when you approved “{payment.releasedByMilestone}”.
                  </p>
                ) : null}
              </div>
            </div>
            <a
              className="btn btn--sm btn--primary"
              href={payment.payUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Pay invoice
            </a>
          </section>
        );
      })}

      {payments.length === 0 ? (
        <div className="panel panel__body">
          <p className="muted">No payment records on file yet.</p>
        </div>
      ) : (
        <>
          <div className="panel panel--clip">
            <table className="tbl pay-table">
              <thead>
                <tr>
                  <th scope="col">Payment</th>
                  <th scope="col">Project</th>
                  <th scope="col" className="num">
                    Amount
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Receipt</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => {
                  const status = statusPill(payment, now);
                  const amount =
                    formatPaymentGateAmount(payment.amount, payment.currency) ??
                    "See invoice";
                  const isDue = payment.status === "ATTACHED";
                  return (
                    <tr key={payment.id}>
                      <td data-label="Payment">
                        {isDue ? <strong>{payment.label}</strong> : payment.label}
                      </td>
                      <td data-label="Project">
                        {payment.projectName ?? "None"}
                      </td>
                      <td data-label="Amount" className="num">
                        {isDue ? <strong>{amount}</strong> : amount}
                      </td>
                      <td data-label="Status">
                        <span className={`pill ${status.pill}`}>
                          {status.label}
                        </span>
                      </td>
                      <td data-label="Receipt">
                        {payment.receiptUrl ? (
                          <a
                            href={payment.receiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            View
                          </a>
                        ) : (
                          "None"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="pay-totals">
            <div className="panel pay-total">
              <p className="lbl">Paid to date</p>
              <p className="tab pay-total__value">
                {total(
                  payments.filter((p) => p.status === "PAID"),
                  currency,
                )}
              </p>
            </div>
            <div className="panel pay-total">
              <p className="lbl">Due now</p>
              <p className="tab pay-total__value">{total(due, currency)}</p>
            </div>
            <div className="panel pay-total">
              <p className="lbl">Still to come</p>
              <p className="tab pay-total__value">
                {total(
                  payments.filter((p) => p.status === "PENDING"),
                  currency,
                )}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
