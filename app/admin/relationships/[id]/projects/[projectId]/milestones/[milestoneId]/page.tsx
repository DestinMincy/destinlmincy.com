import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ReminderButton } from "@/components/admin/ReminderButton";
import { WorkPageHead } from "@/components/admin/work/Crumbs";
import {
  firstName,
  formatLongDay,
  formatShortDay,
  gateWithAmount,
} from "@/components/admin/work/format";
import {
  DELIVERABLE_TYPE_LABELS,
  DELIVERABLE_VISIBILITY_LABELS,
  MilestoneStatusPill,
} from "@/components/admin/work/pills";
import { getRelationshipHeader } from "@/components/admin/work/queries";
import { shortDate } from "@/lib/admin/format";
import { WAIT_LATE_AFTER_DAYS, elapsedDays } from "@/lib/admin/steps";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { getProject } from "@/lib/client-work/queries";
import { getMilestone, listMilestones } from "@/lib/milestones/queries";
import { getPaymentGate } from "@/lib/payment-gates/queries";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";
import { reminderCoolingDown, reminderLine } from "@/lib/reminders";

import "@/app/styles/admin-b.css";

export const metadata: Metadata = {
  title: "Milestone",
};

interface MilestoneDetailPageProps {
  params: Promise<{ id: string; projectId: string; milestoneId: string }>;
}

export default async function MilestoneDetailPage({
  params,
}: MilestoneDetailPageProps) {
  await requireAdminForPage();

  const { id, projectId, milestoneId } = await params;
  const [relationship, project] = await Promise.all([
    getRelationshipHeader(id),
    getProject(id, projectId),
  ]);

  if (!relationship || !project) {
    notFound();
  }

  const [milestone, projectMilestones] = await Promise.all([
    getMilestone(milestoneId, id),
    listMilestones(id, { projectId }),
  ]);

  if (!milestone || milestone.project.id !== projectId) {
    notFound();
  }

  const gate = milestone.paymentDependencyId
    ? await getPaymentGate(id, milestone.paymentDependencyId)
    : null;

  const base = `/admin/relationships/${id}`;
  const projectHref = `${base}/projects/${projectId}`;
  const milestoneHref = `${projectHref}/milestones/${milestoneId}`;
  // "Milestone 3 of 4" (A13) uses the stored number. A deleted milestone
  // leaves a gap, and "5 of 4" would read wrong, so the count is shown only
  // while the project's numbers run 1 to the count with none missing.
  const total = projectMilestones.length;
  const unbroken = projectMilestones.every((m) => m.number <= total);
  const numberLabel = unbroken
    ? `Milestone ${milestone.number} of ${total}`
    : `Milestone ${milestone.number}`;
  const client = firstName(relationship.primaryContactName) ?? relationship.name;
  const waitingOnClient =
    milestone.approvalRequired && milestone.status === "READY_FOR_REVIEW";
  // The wait runs from when it was put up for review (Unit 17 R6).
  const now = new Date();
  const readySince = milestone.readyForReviewAt ?? milestone.updatedAt;
  const waitLate = elapsedDays(readySince, now) > WAIT_LATE_AFTER_DAYS;
  const reminded = reminderLine("Resent", milestone, now);

  return (
    <div className="ad-page">
      <WorkPageHead
        crumbs={[
          { label: "Relationships", href: "/admin/relationships" },
          { label: relationship.name, href: base },
          { label: project.name, href: projectHref },
          { label: "Milestones", href: `${projectHref}/milestones` },
          { label: milestone.title },
        ]}
        title={milestone.title}
        sub={`${numberLabel}, ${project.name}`}
        actions={
          <>
            <Link className="btn btn--sm btn--secondary" href={`${milestoneHref}/edit`}>
              Edit
            </Link>
            <Link
              className="btn btn--sm btn--primary"
              href={`${projectHref}/deliverables/new?milestoneId=${milestoneId}`}
            >
              Add deliverable
            </Link>
          </>
        }
      />

      {waitingOnClient ? (
        <div className="panel aw-wait">
          <span className="hex hex--gold" aria-hidden="true" />
          <div className="aw-wait__body">
            <p className={`aw-wait__text${waitLate ? " aw-wait__text--late" : ""}`}>
              Waiting on {client} to approve since {shortDate(readySince)}.
            </p>
            {reminded ? <p className="lbl aw-wait__sub">{reminded}</p> : null}
          </div>
          <ReminderButton
            kind="milestone"
            clientRelationshipId={id}
            itemId={milestone.id}
            label="Send a nudge"
            resentRecently={reminderCoolingDown(milestone.lastReminderAt, now)}
            className="aw-wait__act"
          />
        </div>
      ) : null}

      <div className="aw-grid aw-grid--even">
        <div className="aw-col">
          {milestone.clientFacingUpdate ? (
            <section className="panel panel--clip" aria-labelledby="client-sees-heading">
              <div className="panel__head">
                <h2 className="panel__title" id="client-sees-heading">
                  What the client sees
                </h2>
              </div>
              <div className="panel__body">
                <p className="aw-text aw-text--lg">{milestone.clientFacingUpdate}</p>
              </div>
            </section>
          ) : null}

          <section className="panel panel--clip" aria-labelledby="deliverables-heading">
            <div className="panel__head">
              <h2 className="panel__title" id="deliverables-heading">
                Deliverables
              </h2>
            </div>
            {milestone.deliverables.length === 0 ? (
              <p className="ad-empty">No deliverables on this milestone.</p>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Deliverable</th>
                    <th scope="col">Type</th>
                    <th scope="col">Visible to</th>
                    <th scope="col">Added</th>
                  </tr>
                </thead>
                <tbody>
                  {milestone.deliverables.map((deliverable) => (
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
                      <td data-label="Visible to">
                        {DELIVERABLE_VISIBILITY_LABELS[deliverable.visibility]}
                      </td>
                      <td data-label="Added">
                        <span className="tab">
                          {formatShortDay(deliverable.createdAt)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="panel panel--clip" aria-labelledby="approvals-heading">
            <div className="panel__head">
              <h2 className="panel__title" id="approvals-heading">
                Approval history
              </h2>
            </div>
            <div className="panel__body">
              {milestone.approvals.length === 0 ? (
                <p className="lbl">No approvals or change requests yet.</p>
              ) : (
                <ol className="aw-history">
                  {milestone.approvals.map((approval) => {
                    const actor = firstName(approval.actorName) ?? "The client";
                    const verb =
                      approval.action === "APPROVED" ? "approved" : "requested changes";
                    return (
                      <li key={approval.id}>
                        <p className="lbl tab">{formatShortDay(approval.createdAt)}</p>
                        <p>
                          <strong>
                            {actor} {verb}
                            {approval.note ? ":" : "."}
                          </strong>
                          {approval.note ? ` “${approval.note}”` : null}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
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
                  <MilestoneStatusPill status={milestone.status} />
                </dd>
                <dt>Target</dt>
                <dd className="tab">
                  {milestone.targetDate ? formatLongDay(milestone.targetDate) : "Not set"}
                </dd>
                <dt>Approval</dt>
                <dd>{milestone.approvalRequired ? "Required" : "Not required"}</dd>
                <dt>Payment</dt>
                <dd className="tab">
                  {gate
                    ? gateWithAmount(
                        gate.label,
                        formatPaymentGateAmount(gate.amount, gate.currency),
                      )
                    : "None"}
                </dd>
              </dl>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
