import type { Metadata } from "next";
import Link from "next/link";

import {
  GATE_STATUS_LABEL,
  GATE_STATUS_PILL,
} from "@/components/admin/contracts/format";
import { ReminderButton } from "@/components/admin/ReminderButton";
import { listAllPayments, SETTLED_PAYMENT_LIST_DAYS } from "@/lib/admin/lists";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { formatCalendarDate } from "@/lib/dates/calendar";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";
import { reminderCoolingDown } from "@/lib/reminders";

import "@/app/styles/admin-d.css";

export const metadata: Metadata = {
  title: "Payments",
};

/** A26: every payment across every client, with the money totals on top. */
export default async function AllPaymentsPage() {
  await requireAdminForPage();

  const now = new Date();
  const { rows, totals } = await listAllPayments(now);

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">Payments</h1>
          <p className="ad-page-sub">Across every client</p>
        </div>
      </div>

      <dl className="al-stats">
        <div className="panel al-stat">
          <dt className="lbl">Outstanding</dt>
          <dd className="tab al-stat__value">{totals.outstanding ?? "$0.00"}</dd>
        </div>
        <div className="panel al-stat">
          <dt className="lbl">Overdue</dt>
          <dd className={`tab al-stat__value${totals.overdue ? " al-stat__value--bad" : ""}`}>
            {totals.overdue ?? "$0.00"}
          </dd>
        </div>
        <div className="panel al-stat">
          <dt className="lbl">Paid this month</dt>
          <dd className="tab al-stat__value">{totals.paidThisMonth ?? "$0.00"}</dd>
        </div>
      </dl>

      <section className="panel panel--clip" aria-label="Payments">
        {rows.length === 0 ? (
          <p className="ad-empty">No payments yet.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Payment</th>
                <th scope="col">Client</th>
                <th scope="col" className="num">
                  Amount
                </th>
                <th scope="col">Due</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((gate) => {
                const base = `/admin/relationships/${gate.relationship.id}/payment-gates`;
                const amount = formatPaymentGateAmount(gate.amount, gate.currency);
                return (
                  <tr key={gate.id}>
                    <td data-label="Payment">
                      <Link className="al-name" href={`${base}/${gate.id}/edit`}>
                        {gate.label}
                      </Link>
                    </td>
                    <td data-label="Client">{gate.relationship.name}</td>
                    <td data-label="Amount" className="num">
                      {amount ?? <span className="al-none">Not set</span>}
                    </td>
                    <td data-label="Due">
                      {gate.dueDate ? (
                        <span className={`tab${gate.overdue ? " al-overdue" : ""}`}>
                          {formatCalendarDate(gate.dueDate)}
                        </span>
                      ) : (
                        <span className="al-none">Not set</span>
                      )}
                    </td>
                    <td data-label="Status">
                      {gate.overdue ? (
                        <span className="pill pill--bad">Overdue</span>
                      ) : (
                        <span className={`pill ${GATE_STATUS_PILL[gate.status]}`}>
                          {GATE_STATUS_LABEL[gate.status]}
                        </span>
                      )}
                    </td>
                    <td data-label="">
                      {gate.status === "PENDING" ? (
                        <Link className="btn btn--sm btn--secondary" href={`${base}/${gate.id}/edit`}>
                          Attach invoice
                        </Link>
                      ) : gate.status === "ATTACHED" && gate.stripeUrl && gate.overdue ? (
                        // The board's overdue row: Send reminder (Unit 17 R9).
                        <ReminderButton
                          kind="payment"
                          clientRelationshipId={gate.relationship.id}
                          itemId={gate.id}
                          label="Send reminder"
                          resentRecently={reminderCoolingDown(gate.lastReminderAt, now)}
                          className="al-remind"
                        />
                      ) : gate.status === "ATTACHED" && gate.stripeUrl ? (
                        <a
                          className="btn btn--sm btn--quiet"
                          href={gate.stripeUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open
                        </a>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <p className="lbl">
        Paid and waived payments older than {SETTLED_PAYMENT_LIST_DAYS} days are on each
        client&rsquo;s Payments page.
      </p>
    </div>
  );
}
