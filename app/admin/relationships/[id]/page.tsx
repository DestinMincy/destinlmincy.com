import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  attachClientUserAction,
  removeClientUserAction,
  updateLifecycleAction,
} from "@/app/admin/relationships/actions";
import { AttachClientUserForm } from "@/components/admin/AttachClientUserForm";
import { LifecycleControl } from "@/components/admin/LifecycleControl";
import { RelationshipHeader } from "@/components/admin/RelationshipHeader";
import { RemoveMembershipButton } from "@/components/admin/RemoveMembershipButton";
import { WaitAction } from "@/components/admin/today/WaitAction";
import { firstName, shortDate, shortDay } from "@/lib/admin/format";
import { getRelationshipOverview } from "@/lib/admin/relationship";
import { deriveSteps, isWaitLate, stepHref, stepReminderLine, stepTitle } from "@/lib/admin/steps";
import type { Step } from "@/lib/admin/steps";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { PROJECT_STATUS_LABELS, PROJECT_STATUS_TONE } from "@/lib/client-work/types";

import "@/app/styles/admin-a.css";

export const metadata: Metadata = {
  title: "Relationship",
};

const PROJECT_PILL = { neutral: "neutral", signal: "blue", success: "ok", muted: "outline" } as const;

interface RelationshipDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ invite?: string | string[] }>;
}

interface StepRow {
  title: string;
  detail: string | null;
  pill: [string, string];
  action: [string, string] | null;
  /** Client waits: the reminder line and the 14-day / overdue red (Unit 17 R6). */
  reminded?: string | null;
  late?: boolean;
}

function stepRow(step: Step, waitingOn: string, now: Date): StepRow {
  const href = stepHref(step);
  const wait =
    step.on === "client"
      ? { reminded: stepReminderLine(step, now), late: isWaitLate(step, now) }
      : {};
  switch (step.kind) {
    case "send-proposal":
      return { title: stepTitle(step), detail: null, pill: ["Proposal", "blue"], action: null };
    case "generate-contract":
      return { title: stepTitle(step), detail: null, pill: ["Contracted", "blue"], action: ["Generate", href] };
    case "changes-requested":
      return {
        title: stepTitle(step),
        detail: step.note ? `“${step.note}”` : null,
        pill: ["Changes", "bad"],
        action: ["Reply", href],
      };
    case "milestone-review":
      return {
        title: `Milestone review: ${step.title}`,
        detail: `Waiting on ${waitingOn} since ${shortDate(step.since)}`,
        pill: ["Client", "gold"],
        action: null,
        ...wait,
      };
    case "contract-signing":
      return {
        title: stepTitle(step),
        detail: `Waiting on ${waitingOn} since ${shortDate(step.since)}`,
        pill: ["Client", "gold"],
        action: null,
        ...wait,
      };
    case "gate-unpaid":
      return {
        title: step.label,
        detail: [step.amount, step.dueDate ? `due ${shortDay(step.dueDate)}` : null].filter(Boolean).join(", ") || null,
        pill: ["Invoice sent", "gold"],
        action: ["Open", href],
        ...wait,
      };
  }
}

function stepKey(step: Step): string {
  switch (step.kind) {
    case "changes-requested":
    case "milestone-review":
      return `${step.kind}-${step.milestoneId}`;
    case "contract-signing":
      return `${step.kind}-${step.contractId}`;
    case "gate-unpaid":
      return `${step.kind}-${step.gateId}`;
    default:
      return step.kind;
  }
}

export default async function RelationshipDetailPage({
  params,
  searchParams,
}: RelationshipDetailPageProps) {
  await requireAdminForPage();

  const { id } = await params;
  // Set by createRelationshipAction when the primary contact's invite failed.
  const inviteFailed = (await searchParams).invite === "failed";
  const overview = await getRelationshipOverview(id);

  if (!overview) {
    notFound();
  }

  const { relationship, activity } = overview;
  const base = `/admin/relationships/${relationship.id}`;
  const now = new Date();
  const steps = deriveSteps(relationship, now);
  const waitingOn = firstName(relationship.primaryContactName) ?? "the client";

  return (
    <div className="ad-page">
      <RelationshipHeader relationship={relationship} tab="overview" />

      <div className="ar-overview">
        <div className="ar-col">
          <section className="panel panel--clip" aria-labelledby="ar-steps">
            <div className="panel__head">
              <h2 className="panel__title" id="ar-steps">
                Next steps
              </h2>
            </div>
            {steps.length === 0 ? (
              <p className="ad-empty">Nothing is waiting.</p>
            ) : (
              <ul className="at-rows">
                {steps.map((step) => {
                  const row = stepRow(step, waitingOn, now);
                  return (
                    <li key={stepKey(step)} className="at-row">
                      <div className="at-row__text">
                        <p className="at-row__title">{row.title}</p>
                        {row.detail ? (
                          <p className={row.late ? "lbl at-late" : "lbl"}>{row.detail}</p>
                        ) : null}
                        {row.reminded ? <p className="lbl at-reminded">{row.reminded}</p> : null}
                      </div>
                      <span className={`pill pill--${row.pill[1]}`}>{row.pill[0]}</span>
                      {row.action ? (
                        <Link className="btn btn--sm btn--secondary" href={row.action[1]}>
                          {row.action[0]}
                        </Link>
                      ) : step.on === "client" ? (
                        // A cell even when R6 has no button for this item, so the pill lines up.
                        <span className="at-act">
                          <WaitAction step={step} now={now} className="at-resend" />
                        </span>
                      ) : (
                        <span />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel panel--clip" aria-labelledby="ar-projects">
            <div className="panel__head">
              <h2 className="panel__title" id="ar-projects">
                Projects
              </h2>
              <Link className="btn btn--sm btn--secondary" href={`${base}/projects/new`}>
                New project
              </Link>
            </div>
            {relationship.projects.length === 0 ? (
              <p className="ad-empty">No projects yet.</p>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Project</th>
                    <th scope="col">Status</th>
                    <th scope="col">Milestones</th>
                    <th scope="col">Target</th>
                  </tr>
                </thead>
                <tbody>
                  {relationship.projects.map((p) => {
                    const done = p.milestones.filter((m) => m.status === "APPROVED" || m.status === "COMPLETE").length;
                    return (
                      <tr key={p.id}>
                        <td data-label="Project">
                          <Link className="ar-name" href={`${base}/projects/${p.id}`}>
                            {p.name}
                          </Link>
                        </td>
                        <td data-label="Status">
                          <span className={`pill pill--${PROJECT_PILL[PROJECT_STATUS_TONE[p.status]]}`}>
                            {PROJECT_STATUS_LABELS[p.status]}
                          </span>
                        </td>
                        <td data-label="Milestones">
                          {done} of {p.milestones.length}
                        </td>
                        <td data-label="Target">
                          <span className="tab">{p.targetDate ? shortDay(p.targetDate) : "None"}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          <section className="panel panel--clip" aria-labelledby="ar-activity">
            <div className="panel__head">
              <h2 className="panel__title" id="ar-activity">
                Activity
              </h2>
            </div>
            <div className="panel__body">
              <ol className="ar-activity">
                {activity.map((item) => (
                  <li key={item.key}>
                    <p className="lbl tab">{shortDate(item.at)}</p>
                    <p>{item.text}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>

        <div className="ar-col">
          <section className="panel panel--clip" aria-labelledby="ar-lifecycle">
            <div className="panel__head">
              <h2 className="panel__title" id="ar-lifecycle">
                Lifecycle
              </h2>
            </div>
            <div className="panel__body">
              <LifecycleControl
                action={updateLifecycleAction.bind(null, relationship.id)}
                current={relationship.lifecycle}
              />
            </div>
          </section>

          <section className="panel panel--clip" aria-labelledby="ar-contact">
            <div className="panel__head">
              <h2 className="panel__title" id="ar-contact">
                Contact
              </h2>
            </div>
            <div className="panel__body">
              <dl className="ad-dl">
                <dt>Name</dt>
                <dd>{relationship.primaryContactName || "None"}</dd>
                <dt>Email</dt>
                <dd>
                  {relationship.primaryContactEmail ? (
                    <a href={`mailto:${relationship.primaryContactEmail}`}>{relationship.primaryContactEmail}</a>
                  ) : (
                    "None"
                  )}
                </dd>
                <dt>Phone</dt>
                <dd className="tab">{relationship.primaryContactPhone || "None"}</dd>
                <dt>Legal name</dt>
                <dd>{relationship.legalName || "None"}</dd>
              </dl>
            </div>
          </section>

          <section className="panel panel--clip" aria-labelledby="ar-portal">
            <div className="panel__head">
              <h2 className="panel__title" id="ar-portal">
                Portal access
              </h2>
            </div>
            {relationship.users.length > 0 ? (
              <table className="tbl ar-users">
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {relationship.users.map((user) => (
                    <tr key={user.id}>
                      <td data-label="User">{user.email}</td>
                      <td data-label="Status">
                        {user.status === "INVITED" ? (
                          <span className="pill pill--neutral">Invited</span>
                        ) : (
                          <span className="pill pill--ok">Active</span>
                        )}
                      </td>
                      <td data-label="">
                        <RemoveMembershipButton
                          action={removeClientUserAction.bind(null, relationship.id, user.id)}
                          label={user.name ? `${user.name} (${user.email})` : user.email}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {inviteFailed && relationship.users.length === 0 ? (
              <p className="notice notice--bad ar-invite-failed" role="alert">
                The invitation to {relationship.primaryContactEmail ?? "the primary contact"} didn’t go
                out. Invite them below.
              </p>
            ) : null}
            <AttachClientUserForm action={attachClientUserAction.bind(null, relationship.id)} />
          </section>

          <section className="panel panel--clip" aria-labelledby="ar-notes">
            <div className="panel__head">
              <h2 className="panel__title" id="ar-notes">
                Notes
              </h2>
              <Link className="btn btn--sm btn--quiet" href={`${base}/edit`}>
                Edit
              </Link>
            </div>
            <div className="panel__body">
              <p className="ar-summary">{relationship.summary || "None"}</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
