import type {
  ContractStatus,
  ContractTemplateStatus,
  PaymentGateStatus,
  SubscriptionReferenceStatus,
} from "@/lib/generated/prisma/enums";

/** Short "Oct 3" dates used across the contracts and billing tables (A15 to A23). */
export const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

type Pill = { label: string; pill: string };

/**
 * Admin wording for every ContractStatus (A15, A19). A DRAFT contract that
 * already has its PDF reads as Generated: that is the state the generate
 * flow leaves it in.
 */
export function contractStatusPill(status: ContractStatus, hasPdf: boolean): Pill {
  switch (status) {
    case "DRAFT":
      return hasPdf
        ? { label: "Generated", pill: "pill--neutral" }
        : { label: "Draft", pill: "pill--neutral" };
    case "GENERATED":
      return { label: "Generated", pill: "pill--neutral" };
    case "SENT_FOR_SIGNING":
      return { label: "Out for signature", pill: "pill--gold" };
    case "CLIENT_SIGNED":
      return { label: "Client signed", pill: "pill--blue" };
    case "COMPLETE":
      return { label: "Signed by both", pill: "pill--ok" };
    case "VOIDED":
      return { label: "Voided", pill: "pill--outline" };
  }
}

export const TEMPLATE_STATUS_PILL: Record<ContractTemplateStatus, Pill> = {
  DRAFT: { label: "Draft", pill: "pill--neutral" },
  PUBLISHED: { label: "Published", pill: "pill--ok" },
  ARCHIVED: { label: "Archived", pill: "pill--outline" },
};

/** A20/A21: ATTACHED reads "Invoice sent". */
export const GATE_STATUS_LABEL: Record<PaymentGateStatus, string> = {
  PENDING: "Pending",
  ATTACHED: "Invoice sent",
  PAID: "Paid",
  WAIVED: "Waived",
};

export const GATE_STATUS_PILL: Record<PaymentGateStatus, string> = {
  PENDING: "pill--neutral",
  ATTACHED: "pill--gold",
  PAID: "pill--ok",
  WAIVED: "pill--outline",
};

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionReferenceStatus, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  ACTIVE: "Active",
  PAST_DUE: "Past due",
  CANCELED: "Canceled",
  PAUSED: "Paused",
  OVERRIDDEN: "Admin override",
};

/** A22: Admin override is an outlined pill so it never reads as a payment state. */
export const SUBSCRIPTION_STATUS_PILL: Record<SubscriptionReferenceStatus, string> = {
  AWAITING_PAYMENT: "pill--gold",
  ACTIVE: "pill--ok",
  PAST_DUE: "pill--bad",
  CANCELED: "pill--neutral",
  PAUSED: "pill--neutral",
  OVERRIDDEN: "pill--outline",
};

export const SERVICE_TYPE_LABEL: Record<string, string> = {
  HOSTING: "Hosting",
  MAINTENANCE: "Maintenance",
};
