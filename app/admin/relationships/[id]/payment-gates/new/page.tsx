import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PaymentGateForm } from "@/components/admin/PaymentGateForm";
import { PageHead } from "@/components/admin/contracts/PageHead";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getRelationshipIdentity, listProjects } from "@/lib/client-work/queries";
import { createPaymentGateAction } from "@/lib/payment-gates/actions";
import { listContractOptions } from "@/lib/payment-gates/queries";
import { EMPTY_PAYMENT_GATE_FORM_VALUES } from "@/lib/payment-gates/types";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "New payment",
};

interface NewPaymentGatePageProps {
  params: Promise<{ id: string }>;
}

export default async function NewPaymentGatePage({
  params,
}: NewPaymentGatePageProps) {
  await requireAdminForPage();

  const { id } = await params;
  const [relationship, projects, contracts] = await Promise.all([
    getRelationshipIdentity(id),
    listProjects(id),
    listContractOptions(id),
  ]);

  if (!relationship) {
    notFound();
  }

  const activeProjects = projects
    .filter((p) => p.status !== "ARCHIVED")
    .map((p) => ({ id: p.id, name: p.name }));

  const base = `/admin/relationships/${id}`;

  return (
    <div className="ad-page">
      <PageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Payments", href: `${base}/payment-gates` },
          { label: "New" },
        ]}
        title="New payment"
      />

      <div className="ac-formcol">
        <PaymentGateForm
          action={createPaymentGateAction.bind(null, id)}
          initialValues={EMPTY_PAYMENT_GATE_FORM_VALUES}
          projects={activeProjects}
          contracts={contracts}
          submitLabel="Add payment"
          cancelHref={`${base}/payment-gates`}
        />
      </div>
    </div>
  );
}
