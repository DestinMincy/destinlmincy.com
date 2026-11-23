import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProjectStatusBadge } from "@/components/admin/ClientWorkStatusBadge";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import { formatLongDay } from "@/components/admin/work/format";
import { MilestoneTable, type GateSummary } from "@/components/admin/work/MilestoneTable";
import { getApplicationSiteType } from "@/components/admin/work/queries";
import {
  DELIVERABLE_TYPE_LABELS,
  DELIVERABLE_VISIBILITY_LABELS,
} from "@/components/admin/work/pills";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getProject, getRelationshipIdentity } from "@/lib/client-work/queries";
import { APPLICATION_SITE_TYPE_LABELS } from "@/lib/client-work/types";
import { listDeliverables, listMilestones } from "@/lib/milestones/queries";
import { listPaymentGates } from "@/lib/payment-gates/queries";
import { isPaymentGateSatisfied } from "@/lib/payment-gates/types";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Project",
};

interface ProjectDetailPageProps {
  params: Promise<{ id: string; projectId: string }>;
}

function approvalsSummary(milestones: { approvalRequired: boolean }[]): string {
  if (milestones.length === 0) return "No milestones yet";
  const required = milestones.filter((m) => m.approvalRequired).length;
  if (required === milestones.length) return "Every milestone needs client approval";
  return `${required} of ${milestones.length} milestones need client approval`;
}

export default async function ProjectDetailPage({
  params,
}: ProjectDetailPageProps) {
  await requireAdminForPage();

  const { id, projectId } = await params;
  const [relationship, project] = await Promise.all([
    getRelationshipIdentity(id),
    getProject(id, projectId),
  ]);

  if (!relationship || !project) {
    notFound();
  }

  const [milestones, deliverables, paymentGates, siteType] = await Promise.all([
    listMilestones(id, { projectId }),
    listDeliverables(id, { projectId }),
    listPaymentGates(id),
    getApplicationSiteType(id, project.applicationSiteId),
  ]);

  const gates = new Map<string, GateSummary>(
    paymentGates.map((gate) => [gate.id, { label: gate.label, status: gate.status }]),
  );
  const blockingGates = paymentGates.filter(
    (gate) =>
      gate.projectId === projectId &&
      gate.requiredBeforeWork &&
      !isPaymentGateSatisfied(gate.status),
  );

  const base = `/admin/relationships/${id}`;
  const projectHref = `${base}/projects/${projectId}`;
  const start = project.startDate ?? project.startsAt;
  const clientDescription =
    project.clientFacingDescription ?? project.clientDescription;
  const sub =
    project.applicationSite && siteType
      ? `${relationship.name}. ${APPLICATION_SITE_TYPE_LABELS[siteType]}: ${project.applicationSite.name}.`
      : `${relationship.name}.`;

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: "Projects", href: `${base}/projects` },
          { label: project.name },
        ]}
        title={project.name}
        sub={sub}
        actions={
          <>
            <Link className="btn btn--sm btn--secondary" href={`${projectHref}/edit`}>
              Edit
            </Link>
            <Link
              className="btn btn--sm btn--primary"
              href={`${projectHref}/milestones/new`}
            >
              Add milestone
            </Link>
          </>
        }
      />

      {blockingGates.length > 0 ? (
        <p className="notice notice--info" role="status">
          {blockingGates.length === 1
            ? "1 required payment is unpaid. This project cannot start until it is paid or waived."
            : `${blockingGates.length} required payments are unpaid. This project cannot start until they are paid or waived.`}
        </p>
      ) : null}

      <div className="aw-grid">
        <div className="aw-col">
          <section className="panel panel--clip" aria-labelledby="milestones-heading">
            <div className="panel__head">
              <h2 className="panel__title" id="milestones-heading">
                Milestones
              </h2>
              <Link className="aw-head-link" href={`${projectHref}/milestones`}>
                Open milestones
              </Link>
            </div>
            {milestones.length === 0 ? (
              <p className="ad-empty">No milestones yet.</p>
            ) : (
              <MilestoneTable
                milestones={milestones}
                gates={gates}
                hrefBase={`${projectHref}/milestones`}
              />
            )}
          </section>

          <section className="panel panel--clip" aria-labelledby="deliverables-heading">
            <div className="panel__head">
              <h2 className="panel__title" id="deliverables-heading">
                Deliverables
              </h2>
              <Link
                className="btn btn--sm btn--secondary"
                href={`${projectHref}/deliverables/new`}
              >
                Add deliverable
              </Link>
            </div>
            {deliverables.length === 0 ? (
              <p className="ad-empty">No deliverables yet.</p>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Deliverable</th>
                    <th scope="col">Type</th>
                    <th scope="col">Milestone</th>
                    <th scope="col">Visible to</th>
                  </tr>
                </thead>
                <tbody>
                  {deliverables.map((deliverable) => (
                    <tr key={deliverable.id}>
                      <td data-label="Deliverable">
                        {deliverable.url ? (
                          <a
                            className="aw-name"
                            href={deliverable.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {deliverable.label}
                          </a>
                        ) : (
                          deliverable.label
                        )}
                      </td>
                      <td data-label="Type">
                        {DELIVERABLE_TYPE_LABELS[deliverable.type]}
                      </td>
                      <td data-label="Milestone">
                        {deliverable.milestone ? (
                          deliverable.milestone.title
                        ) : (
                          <span className="aw-none">None</span>
                        )}
                      </td>
                      <td data-label="Visible to">
                        {DELIVERABLE_VISIBILITY_LABELS[deliverable.visibility]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <div className="aw-col">
          <section className="panel panel--clip" aria-labelledby="details-heading">
            <div className="panel__head">
              <h2 className="panel__title" id="details-heading">
                Details
              </h2>
            </div>
            <div className="panel__body">
              <dl className="ad-dl aw-dl">
                <dt>Status</dt>
                <dd>
                  <ProjectStatusBadge status={project.status} />
                </dd>
                <dt>Approvals</dt>
                <dd>{approvalsSummary(milestones)}</dd>
                <dt>Start</dt>
                <dd className="tab">{start ? formatLongDay(start) : "Not set"}</dd>
                <dt>Target</dt>
                <dd className="tab">
                  {project.targetDate ? formatLongDay(project.targetDate) : "Not set"}
                </dd>
                <dt>Site or app</dt>
                <dd>
                  {project.applicationSite ? (
                    <Link
                      href={`${base}/applications/${project.applicationSite.id}/edit`}
                    >
                      {project.applicationSite.name}
                    </Link>
                  ) : (
                    "None"
                  )}
                </dd>
              </dl>
            </div>
          </section>

          {clientDescription ? (
            <section className="panel panel--clip" aria-labelledby="client-description-heading">
              <div className="panel__head">
                <h2 className="panel__title" id="client-description-heading">
                  Client description
                </h2>
              </div>
              <div className="panel__body">
                <p className="aw-text">{clientDescription}</p>
              </div>
            </section>
          ) : null}

          {project.summary ? (
            <section className="panel panel--clip" aria-labelledby="summary-heading">
              <div className="panel__head">
                <h2 className="panel__title" id="summary-heading">
                  Internal summary
                </h2>
              </div>
              <div className="panel__body">
                <p className="aw-text">{project.summary}</p>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
