import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import {
  GATE_STATUS_LABEL,
  GATE_STATUS_PILL,
} from "@/components/admin/contracts/format";
import { getRelationshipHead } from "@/components/admin/contracts/queries";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { formatCalendarDate } from "@/lib/dates/calendar";
import { contractName, listPaymentGates } from "@/lib/payment-gates/queries";
import {
  PAYMENT_GATE_TYPE_LABELS,
  formatPaymentGateAmount,
  isPaymentGateOverdue,
} from "@/lib/payment-gates/types";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Payments",
};

interface PaymentGatesPageProps {
  params: Promise<{ id: string }>;
}

export default async function PaymentGatesPage({
  params,
}: PaymentGatesPageProps) {
  await requireAdminForPage();

  const { id } = await params;
  const [relationship, paymentGates] = await Promise.all([
    getRelationshipHead(id),
    listPaymentGates(id),
  ]);

  if (!relationship) {
    notFound();
  }

  const now = new Date();
  const base = `/admin/relationships/${id}/payment-gates`;

  return (
    <div className="ad-page">
      <RelationshipHeader relationship={relationship} tab="payment-gates" />

      <section className="panel panel--clip" aria-labelledby="payments-heading">
        <div className="panel__head">
          <h2 className="panel__title" id="payments-heading">
            Payments
          </h2>
          <Link className="btn btn--sm btn--primary" href={`${base}/new`}>
            Add payment
          </Link>
        </div>

        {paymentGates.length === 0 ? (
          <p className="ad-empty">
            No payments yet. Add one to link a Stripe invoice or payment link
            to this client’s work.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Payment</th>
                <th scope="col">Type</th>
                <th scope="col">Project</th>
                <th scope="col" className="num">
                  Amount
                </th>
                <th scope="col">Due</th>
                <th scope="col">Required before work</th>
                <th scope="col">Status</th>
                <th scope="col">Stripe invoice</th>
              </tr>
            </thead>
            <tbody>
              {paymentGates.map((gate) => {
                const overdue = isPaymentGateOverdue(gate, now);
                const amount = formatPaymentGateAmount(gate.amount, gate.currency);
                // Payment links (plink_, buy.stripe.com) read differently from invoices.
                const isLink =
                  (gate.stripeId?.startsWith("plink_") ?? false) ||
                  (gate.stripeUrl?.includes("buy.stripe.com") ?? false);
                return (
                  <tr key={gate.id}>
                    <td data-label="Payment">
                      <span>
                        <Link className="ac-strong" href={`${base}/${gate.id}/edit`}>
                          {gate.label}
                        </Link>
                        {gate.contract ? (
                          <span className="lbl ac-trunc ap-id" title={contractName(gate.contract)}>
                            {contractName(gate.contract)}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td data-label="Type">{PAYMENT_GATE_TYPE_LABELS[gate.paymentType]}</td>
                    <td data-label="Project">
                      {gate.project ? (
                        gate.project.name
                      ) : (
                        <span className="ac-none">None</span>
                      )}
                    </td>
                    <td data-label="Amount" className="num">
                      {amount ?? <span className="ac-none">Not set</span>}
                    </td>
                    <td data-label="Due">
                      {gate.dueDate ? (
                        <span>
                          <span className="tab">{formatCalendarDate(gate.dueDate)}</span>
                          {overdue ? <span className="ap-overdue">Overdue</span> : null}
                        </span>
                      ) : (
                        <span className="ac-none">Not set</span>
                      )}
                    </td>
                    <td data-label="Required before work">
                      {gate.requiredBeforeWork ? "Yes" : "No"}
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${GATE_STATUS_PILL[gate.status]}`}>
                        {GATE_STATUS_LABEL[gate.status]}
                      </span>
                    </td>
                    <td data-label="Stripe invoice" className="ap-stripe">
                      {gate.stripeUrl ? (
                        <span>
                          <a href={gate.stripeUrl} target="_blank" rel="noreferrer">
                            {isLink ? "Open payment link" : "Open invoice"}
                          </a>
                          {gate.stripeId ? (
                            <span className="lbl tab ac-trunc ap-id" title={gate.stripeId}>
                              {gate.stripeId}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="ac-none">Not attached</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
