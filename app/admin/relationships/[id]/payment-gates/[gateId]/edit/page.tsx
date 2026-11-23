import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PaymentGateForm } from "@/components/admin/PaymentGateForm";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { dateToInputValue } from "@/lib/client-work/format";
import { getRelationshipIdentity, listProjects } from "@/lib/client-work/queries";
import {
  deletePaymentGateAction,
  updatePaymentGateAction,
} from "@/lib/payment-gates/actions";
import { getPaymentGate, listContractOptions } from "@/lib/payment-gates/queries";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Edit payment",
};

interface EditPaymentGatePageProps {
  params: Promise<{ id: string; gateId: string }>;
}

export default async function EditPaymentGatePage({
  params,
}: EditPaymentGatePageProps) {
  await requireAdminForPage();

  const { id, gateId } = await params;
  const [relationship, gate, projects] = await Promise.all([
    getRelationshipIdentity(id),
    getPaymentGate(id, gateId),
    listProjects(id),
  ]);

  if (!relationship || !gate) {
    notFound();
  }

  const contractOptions = await listContractOptions(id, gate.contractId);

  // Archived projects stay selectable only when the gate already points at one.
  const projectOptions = projects
    .filter((p) => p.status !== "ARCHIVED" || p.id === gate.projectId)
    .map((p) => ({ id: p.id, name: p.name }));

  const base = `/admin/relationships/${id}`;

  return (
    <div className="ad-page">
      <PageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Payments", href: `${base}/payment-gates` },
          { label: gate.label },
          { label: "Edit" },
        ]}
        title="Edit payment"
      />

      <div className="ac-formcol">
        <PaymentGateForm
          action={updatePaymentGateAction.bind(null, id, gateId)}
          initialValues={{
            label: gate.label,
            projectId: gate.projectId ?? "",
            contractId: gate.contractId ?? "",
            status: gate.status,
            paymentType: gate.paymentType,
            amount: gate.amount ? gate.amount.toString() : "",
            currency: gate.currency,
            dueDate: dateToInputValue(gate.dueDate),
            requiredBeforeWork: gate.requiredBeforeWork,
            stripeUrl: gate.stripeUrl ?? "",
            stripeId: gate.stripeId ?? "",
          }}
          projects={projectOptions}
          contracts={contractOptions}
          deleteAction={deletePaymentGateAction.bind(null, id, gateId)}
          submitLabel="Save payment"
          cancelHref={`${base}/payment-gates`}
        />
      </div>
    </div>
  );
}
