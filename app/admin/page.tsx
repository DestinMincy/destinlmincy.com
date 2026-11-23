import type { Metadata } from "next";
import Link from "next/link";

import { RetryArchiveButton } from "@/components/admin/today/RetryArchiveButton";
import { WaitAction } from "@/components/admin/today/WaitAction";
import { longDate, relativeAge, shortDay } from "@/lib/admin/format";
import {
  elapsedDays,
  formatDays,
  isWaitLate,
  stepHref,
  stepReminderLine,
  stepTitle,
} from "@/lib/admin/steps";
import type { ClientStep, YourStep } from "@/lib/admin/steps";
import { getTodayData } from "@/lib/admin/today";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import type { StripeConnection } from "@/lib/billing/stripe-status";
import { LIFECYCLE_LABELS } from "@/lib/relationships/types";

import "@/app/styles/admin-a.css";

export const metadata: Metadata = {
  title: "Today",
};

const YOUR_PILL: Record<YourStep["kind"], { label: string; tone: string; action: string }> = {
  "send-proposal": { label: "Proposal", tone: "blue", action: "Open" },
  "generate-contract": { label: "Contracted", tone: "blue", action: "Generate" },
  "changes-requested": { label: "Changes", tone: "bad", action: "Reply" },
};

const STRIPE_LINE: Record<StripeConnection["state"], string> = {
  connected: "Stripe: connected",
  "not-configured": "Stripe: not set up",
  rejected: "Stripe: key rejected",
  unreachable: "Stripe: could not reach Stripe",
};

function yourDetail(step: YourStep): string {
  if (step.kind === "changes-requested" && step.note) {
    return `${step.relationshipName}: “${step.note}”`;
  }
  return step.relationshipName;
}

function clientDetail(step: ClientStep): string {
  switch (step.kind) {
    case "gate-unpaid":
      return step.amount ? `${step.relationshipName}, ${step.amount}` : step.relationshipName;
    case "contract-signing":
      return `${step.relationshipName}, DocuSign`;
    case "milestone-review":
      return `${step.relationshipName}, “${step.title}”`;
  }
}

export default async function AdminTodayPage() {
  await requireAdminForPage();

  const now = new Date();
  const data = await getTodayData(now);
  const { waitingOnYou, waitingOnClients, pipeline, money, dueThisWeek, signals, stripe } = data;

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">Today</h1>
          <p className="ad-page-sub">{longDate(now)}</p>
        </div>
      </div>

      <div className="at-grid at-grid--2">
        <section className="panel panel--clip" aria-labelledby="at-you">
          <div className="panel__head at-head">
            <h2 className="panel__title" id="at-you">
              Waiting on you <span className="tab at-count">{waitingOnYou.length}</span>
            </h2>
            <Link href="/admin/relationships?needs=1" className="at-head__link">
              All tasks
            </Link>
          </div>
          {waitingOnYou.length === 0 ? (
            <p className="ad-empty">Nothing is waiting on you.</p>
          ) : (
            <ul className="at-rows">
              {waitingOnYou.map((step) => {
                const pill = YOUR_PILL[step.kind];
                return (
                  <li key={`${step.kind}-${step.relationshipId}-${"milestoneId" in step ? step.milestoneId : ""}`} className="at-row">
                    <div className="at-row__text">
                      <p className="at-row__title">{stepTitle(step)}</p>
                      <p className="lbl">{yourDetail(step)}</p>
                    </div>
                    <span className={`pill pill--${pill.tone}`}>{pill.label}</span>
                    <Link className="btn btn--sm btn--secondary" href={stepHref(step)}>
                      {pill.action}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel panel--clip" aria-labelledby="at-clients">
          <div className="panel__head at-head">
            <h2 className="panel__title at-title-hex" id="at-clients">
              <span className="hex hex--gold at-hex" aria-hidden="true" />
              Waiting on clients <span className="tab at-count">{waitingOnClients.length}</span>
            </h2>
            <p className="lbl">oldest first</p>
          </div>
          {waitingOnClients.length === 0 ? (
            <p className="ad-empty">Nothing is waiting on clients.</p>
          ) : (
            <ul className="at-rows">
              {waitingOnClients.map((step) => {
                const days = elapsedDays(step.since, now);
                const late = isWaitLate(step, now);
                const reminded = stepReminderLine(step, now);
                const who = step.kind === "milestone-review" ? step.milestoneId : step.kind === "gate-unpaid" ? step.gateId : step.contractId;
                return (
                  <li key={`${step.kind}-${who}`} className="at-row at-row--wait">
                    <div className="at-row__text">
                      <p className="at-row__title">
                        <Link href={stepHref(step)}>{stepTitle(step)}</Link>
                      </p>
                      <p className="lbl">
                        {clientDetail(step)}
                        {reminded ? (
                          <>
                            <br />
                            <span className="at-reminded">{reminded}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <p className={`tab at-days${late ? " at-days--late" : ""}`}>{formatDays(days)}</p>
                    <WaitAction step={step} now={now} className="at-resend" />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="at-pipeline">
        <div className="panel__head at-head">
          <h2 className="panel__title" id="at-pipeline">
            Pipeline
          </h2>
          <p className="lbl">Click a stage to open Relationships filtered to it</p>
        </div>
        <div className="panel__body">
          <ul className="at-stages">
            {pipeline.map((stage) => (
              <li key={stage.lifecycle}>
                <Link className="at-stage" href={`/admin/relationships?lifecycle=${stage.lifecycle}`}>
                  <span className="tab at-stage__n">{stage.count}</span>
                  <span className="lbl">{LIFECYCLE_LABELS[stage.lifecycle]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="at-grid at-grid--3">
        <section className="panel panel--clip" aria-labelledby="at-money">
          <div className="panel__head">
            <h2 className="panel__title" id="at-money">
              Money
            </h2>
          </div>
          <div className="panel__body">
            <dl className="ad-dl">
              <dt>Outstanding</dt>
              <dd className="tab at-strong">{money.outstanding ?? "$0.00"}</dd>
              <dt>Paid this month</dt>
              <dd className="tab at-strong">{money.paidThisMonth ?? "$0.00"}</dd>
              <dt>Past-due subscriptions</dt>
              <dd className="tab">
                {money.pastDueSubscriptions > 0 ? (
                  <Link
                    href={
                      money.pastDueRelationshipId
                        ? `/admin/relationships/${money.pastDueRelationshipId}/subscriptions`
                        : "/admin/subscriptions"
                    }
                  >
                    {money.pastDueSubscriptions}
                  </Link>
                ) : (
                  0
                )}
              </dd>
            </dl>
          </div>
        </section>

        <section className="panel panel--clip" aria-labelledby="at-due">
          <div className="panel__head">
            <h2 className="panel__title" id="at-due">
              Milestones due this week
            </h2>
          </div>
          <div className="panel__body">
            {dueThisWeek.length === 0 ? (
              <p className="lbl">Nothing due this week.</p>
            ) : (
              <ul className="at-list">
                {dueThisWeek.map((m) => (
                  <li key={m.id}>
                    <Link
                      className="at-list__link"
                      href={`/admin/relationships/${m.relationshipId}/projects/${m.projectId}/milestones/${m.id}`}
                    >
                      {m.title}, {m.relationshipName}
                    </Link>
                    <span className="lbl tab">{shortDay(m.targetDate)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel panel--clip" aria-labelledby="at-signals">
          <div className="panel__head">
            <h2 className="panel__title" id="at-signals">
              Signals
            </h2>
          </div>
          <div className="panel__body">
            <ul className="at-list at-list--plain">
              <li>
                {signals.lastDocuSignEventAt
                  ? `DocuSign webhook: last event ${relativeAge(signals.lastDocuSignEventAt, now)}`
                  : "DocuSign webhook: no events yet"}
              </li>
              <li>{STRIPE_LINE[stripe.state]}</li>
              {signals.unresolvedArchiveFailures.map((f) => (
                <li key={f.contractId} className="at-alert">
                  1 contract PDF failed to store.{" "}
                  <RetryArchiveButton clientRelationshipId={f.clientRelationshipId} contractId={f.contractId} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}

