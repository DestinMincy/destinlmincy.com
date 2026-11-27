import Link from "next/link";

import { HexMark } from "@/components/portal/project/HexMark";
import { MilestoneTrack } from "@/components/portal/project/MilestoneTrack";
import { countApproved } from "@/components/portal/project/format";
import { formatCalendarDate, formatInstantDay } from "@/lib/dates/calendar";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";
import type { PortalOverviewGate, PortalProjectSummary } from "@/lib/portal/queries";

import type { ActivityItem, Move } from "./model";

/** P01 "Your move": the things the client can act on now. */
export function YourMovePanel({ moves }: { moves: Move[] }) {
  return (
    <section className="panel panel--clip" aria-labelledby="po-move-heading">
      <div className="po-move__head">
        <HexMark tone="gold" size="sm" />
        <h2 className="po-move__title" id="po-move-heading">
          Your move
        </h2>
      </div>
      <ul className="po-move__list">
        {moves.map((move) =>
          move.kind === "review" ? (
            <li key={move.milestoneId} className="po-move__item">
              <div>
                <p className="po-move__what">Review “{move.title}”</p>
                <p className="po-move__why">
                  {move.projectName}, milestone {move.number}. Ready since{" "}
                  {formatInstantDay(move.readySince)}. Approve it or tell Destin what to change.
                </p>
              </div>
              <div className="po-move__actions">
                <Link
                  className="btn btn--secondary btn--sm"
                  href={`/portal/projects/${move.projectId}?changes=${move.milestoneId}#review-${move.milestoneId}`}
                >
                  Request changes
                </Link>
                <Link
                  className="btn btn--primary btn--sm"
                  href={`/portal/projects/${move.projectId}#review-${move.milestoneId}`}
                >
                  Review and approve
                </Link>
              </div>
            </li>
          ) : (
            <li key={move.gateId} className="po-move__item">
              <div>
                <p className="po-move__what">
                  Pay {move.label}
                  {move.amount ? (
                    <>
                      , <span className="tab">{move.amount}</span>
                    </>
                  ) : null}
                </p>
                <p className="po-move__why">
                  {move.dueDate ? `Due ${formatCalendarDate(move.dueDate)}. ` : null}
                  Card or bank transfer through Stripe.
                </p>
              </div>
              <a
                className="btn btn--primary btn--sm po-move__pay"
                href={move.payUrl}
                target="_blank"
                rel="noreferrer"
              >
                Pay invoice
              </a>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

/** P02 "You're all caught up." */
export function CaughtUpPanel({ workingOn }: { workingOn: string | null }) {
  return (
    <section className="panel po-state" aria-labelledby="po-caught-up">
      <HexMark tone="green" />
      <div>
        <h2 className="po-state__title" id="po-caught-up">
          You’re all caught up.
        </h2>
        <p className="po-state__text">
          {workingOn ? `Destin is working on “${workingOn}”. ` : null}
          You’ll get an email when something needs you.
        </p>
      </div>
    </section>
  );
}

/** P02 first visit, before a project exists. */
export function WelcomePanel() {
  return (
    <section className="panel po-state po-state--stack" aria-labelledby="po-welcome">
      <h2 className="po-state__title" id="po-welcome">
        Welcome to your portal.
      </h2>
      <p className="po-state__text">
        Your proposal and contract will show up here. Destin will email you when it’s ready
        to sign.
      </p>
    </section>
  );
}

/** Overview data could not be loaded. */
export function OverviewErrorPanel({ email }: { email: string }) {
  return (
    <section className="panel po-state po-state--stack" role="alert" aria-labelledby="po-error">
      <h2 className="po-state__title" id="po-error">
        Something went wrong.
      </h2>
      <p className="po-state__text">
        Your projects and payments did not load. Reload the page to try again, or email{" "}
        <a href={`mailto:${email}`}>{email}</a>.
      </p>
      <a className="btn btn--secondary btn--sm" href="/portal">
        Reload
      </a>
    </section>
  );
}

/** P01 project panel: name, progress line, hex track. */
export function ProjectProgressPanel({ project }: { project: PortalProjectSummary }) {
  const total = project.milestones.length;
  const parts: string[] = [];
  if (total > 0) parts.push(`${countApproved(project.milestones)} of ${total} milestones approved.`);
  if (project.targetDate) parts.push(`Launch target ${formatCalendarDate(project.targetDate)}.`);
  const headingId = `po-project-${project.id}`;
  return (
    <section className="panel po-project" aria-labelledby={headingId}>
      <div className="po-project__head">
        <h2 className="po-project__name" id={headingId}>
          {project.name}
        </h2>
        <Link className="po-project__link" href={`/portal/projects/${project.id}`}>
          Project details
        </Link>
      </div>
      {parts.length > 0 ? <p className="po-project__meta">{parts.join(" ")}</p> : null}
      {total > 0 ? (
        <div className="po-project__track">
          <MilestoneTrack milestones={project.milestones} />
        </div>
      ) : null}
    </section>
  );
}

function gatePill(gate: PortalOverviewGate): { label: string; tone: string } {
  switch (gate.status) {
    case "PAID":
      return {
        label: gate.paidAt ? `Paid ${formatInstantDay(gate.paidAt)}` : "Paid",
        tone: "pill--ok",
      };
    case "ATTACHED":
      return {
        label: gate.dueDate ? `Due ${formatCalendarDate(gate.dueDate)}` : "Due",
        tone: "pill--gold",
      };
    case "WAIVED":
      return { label: "Waived", tone: "pill--neutral" };
    default:
      return { label: "Pending", tone: "pill--neutral" };
  }
}

/** P01 payments summary table. */
export function PaymentsSummaryPanel({ gates }: { gates: PortalOverviewGate[] }) {
  return (
    <section className="panel panel--clip" aria-labelledby="po-payments-heading">
      <div className="panel__head">
        <h2 className="panel__title" id="po-payments-heading">
          Payments
        </h2>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col" className="num">
              Amount
            </th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {gates.map((gate) => {
            const pill = gatePill(gate);
            const due = gate.status === "ATTACHED";
            const amount = formatPaymentGateAmount(gate.amount, gate.currency);
            return (
              <tr key={gate.id}>
                <td data-label="Item">{due ? <strong>{gate.label}</strong> : gate.label}</td>
                <td data-label="Amount" className="num">
                  {amount ? due ? <strong>{amount}</strong> : amount : null}
                </td>
                <td data-label="Status">
                  <span className={`pill ${pill.tone}`}>{pill.label}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** P01 recent activity, from stored timestamps. */
export function ActivityPanel({ items }: { items: ActivityItem[] }) {
  return (
    <section className="panel panel--clip" aria-labelledby="po-activity-heading">
      <div className="panel__head">
        <h2 className="panel__title" id="po-activity-heading">
          Recent activity
        </h2>
      </div>
      <div className="panel__body">
        <ol className="po-activity">
          {items.map((item) => (
            <li key={item.id} className="po-activity__item">
              <p className="lbl tab">
                <time dateTime={item.at.toISOString()}>{formatInstantDay(item.at)}</time>
              </p>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
