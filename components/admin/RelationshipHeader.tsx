import Link from "next/link";

import type { ClientRelationshipLifecycle } from "@/lib/generated/prisma/enums";
import { LIFECYCLE_LABELS } from "@/lib/relationships/types";

/** Pill tone per lifecycle (boards A01, A02, A04): ".pill--<tone>". */
export const LIFECYCLE_PILL: Record<ClientRelationshipLifecycle, string> = {
  LEAD: "neutral",
  DISCOVERY: "neutral",
  PROPOSAL: "blue",
  CONTRACTED: "blue",
  AWAITING_PAYMENT: "gold",
  ACTIVE: "ok",
  PAUSED: "outline",
  COMPLETED: "outline",
  ARCHIVED: "outline",
};

export function LifecyclePill({ lifecycle }: { lifecycle: ClientRelationshipLifecycle }) {
  return <span className={`pill pill--${LIFECYCLE_PILL[lifecycle]}`}>{LIFECYCLE_LABELS[lifecycle]}</span>;
}

export type RelationshipTab =
  | "overview"
  | "applications"
  | "projects"
  | "contracts"
  | "payment-gates"
  | "subscriptions";

const TABS: { key: RelationshipTab; label: string; path: string }[] = [
  { key: "overview", label: "Overview", path: "" },
  { key: "applications", label: "Sites and apps", path: "/applications" },
  { key: "projects", label: "Projects", path: "/projects" },
  { key: "contracts", label: "Contracts", path: "/contracts" },
  { key: "payment-gates", label: "Payments", path: "/payment-gates" },
  { key: "subscriptions", label: "Subscriptions", path: "/subscriptions" },
];

/**
 * The relationship page header shared by A04, A06, A08, A15, A20 and A22:
 * breadcrumb, name with lifecycle pill, Edit details, Message client, and
 * the relationship tabs (two rows of three on phone).
 */
export function RelationshipHeader({
  relationship,
  tab,
}: {
  relationship: {
    id: string;
    name: string;
    lifecycle: ClientRelationshipLifecycle;
    primaryContactEmail: string | null;
  };
  tab: RelationshipTab;
}) {
  const base = `/admin/relationships/${relationship.id}`;
  return (
    <header className="ad-rel-head">
      <nav aria-label="Breadcrumb" className="crumb ad-rel-head__crumb">
        <Link href="/admin/relationships">Relationships</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{relationship.name}</span>
      </nav>
      <div className="ad-rel-head__row">
        <div className="ad-rel-head__title">
          <h1 className="disp ad-page-title">{relationship.name}</h1>
          <LifecyclePill lifecycle={relationship.lifecycle} />
        </div>
        <div className="ad-rel-head__actions">
          <Link className="btn btn--sm btn--secondary" href={`${base}/edit`}>
            Edit details
          </Link>
          {relationship.primaryContactEmail ? (
            <a className="btn btn--sm btn--quiet" href={`mailto:${relationship.primaryContactEmail}`}>
              Message client
            </a>
          ) : null}
        </div>
      </div>
      <nav aria-label="Relationship" className="tabs ad-rel-head__tabs">
        {TABS.map((t) => (
          <Link key={t.key} href={`${base}${t.path}`} aria-current={t.key === tab ? "page" : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
