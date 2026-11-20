"use client";

import { useEffect, useEffectEvent, useState, type FormEvent } from "react";

import { HexMark } from "@/components/portal/project/HexMark";
import {
  approveMilestoneAction,
  requestMilestoneChangesAction,
} from "@/lib/portal/actions";

/** Owner decision (P05): an approval waits this long before it is sent. */
const APPROVAL_DELAY_MS = 8000;

export interface ReviewMilestone {
  id: string;
  /** Position in the project, 1-based ("Milestone 3"). */
  number: number;
  title: string;
  /** The milestone's client-facing update, shown as the card body. */
  update: string | null;
}

interface ApprovalFormProps {
  clientRelationshipId: string;
  /** Milestones ready for review that need the client's approval. */
  milestones: ReviewMilestone[];
  /** Open the "What should change?" form for this milestone on load. */
  openChangesFor?: string | null;
}

type Outcome =
  | { kind: "approved"; at: Date; milestone: ReviewMilestone }
  | { kind: "changes"; milestone: ReviewMilestone };

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/**
 * Milestone review cards (P04 ready-for-review card, P05 review form).
 *
 * Approve shows an undo toast and only calls the approveMilestone server
 * action after 8 seconds. Undo inside the window, or leaving the page,
 * cancels it and nothing is sent. Request changes sends at once. The outcome
 * of a decision is kept here, so the card still reads "Approved by you" after
 * the server re-renders the page without this milestone up for review.
 */
export function ApprovalForm({
  clientRelationshipId,
  milestones,
  openChangesFor = null,
}: ApprovalFormProps) {
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [changesOpen, setChangesOpen] = useState<string | null>(openChangesFor);
  const [scheduled, setScheduled] = useState<ReviewMilestone | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const sendApproval = useEffectEvent(async (milestone: ReviewMilestone) => {
    setScheduled(null);
    setBusy(milestone.id);
    const result = await approveMilestoneAction(milestone.id, clientRelationshipId);
    setBusy(null);
    if (result.success) {
      setOutcomes((prev) => ({
        ...prev,
        [milestone.id]: { kind: "approved", at: new Date(), milestone },
      }));
    } else {
      setErrors((prev) => ({
        ...prev,
        [milestone.id]: result.error ?? "Something went wrong. Try again.",
      }));
    }
  });

  // The timer lives in an effect so unmounting (navigating away) clears it.
  useEffect(() => {
    if (!scheduled) return;
    const timer = window.setTimeout(() => {
      void sendApproval(scheduled);
    }, APPROVAL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [scheduled]);

  function clearError(id: string) {
    setErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function approve(milestone: ReviewMilestone) {
    clearError(milestone.id);
    setChangesOpen(null);
    setScheduled(milestone);
  }

  async function sendChanges(milestone: ReviewMilestone, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get("note") ?? "");
    clearError(milestone.id);
    setBusy(milestone.id);
    const result = await requestMilestoneChangesAction(
      milestone.id,
      clientRelationshipId,
      note,
    );
    setBusy(null);
    if (result.success) {
      setChangesOpen(null);
      setOutcomes((prev) => ({ ...prev, [milestone.id]: { kind: "changes", milestone } }));
    } else {
      setErrors((prev) => ({
        ...prev,
        [milestone.id]: result.error ?? "Something went wrong. Try again.",
      }));
    }
  }

  // Cards: everything still up for review, plus decisions made on this visit
  // (the server stops listing those once the decision is recorded).
  const cards = [...milestones];
  for (const outcome of Object.values(outcomes)) {
    if (!cards.some((m) => m.id === outcome.milestone.id)) cards.push(outcome.milestone);
  }
  cards.sort((a, b) => a.number - b.number);

  return (
    <>
      {cards.map((milestone) => {
        const outcome = outcomes[milestone.id];
        const error = errors[milestone.id];
        const headingId = `review-${milestone.id}-title`;
        const name = `Milestone ${milestone.number}: ${milestone.title}`;

        if (outcome?.kind === "approved") {
          return (
            <section
              key={milestone.id}
              id={`review-${milestone.id}`}
              className="panel pp-review pp-review--approved"
              aria-labelledby={headingId}
            >
              <div className="pp-review__head">
                <HexMark tone="green" size="sm" />
                <h2 className="pp-review__title" id={headingId}>
                  {name}
                </h2>
              </div>
              <div className="pp-review__body">
                <p className="pp-review__done" role="status">
                  Approved by you, {dayFormat.format(outcome.at)}
                </p>
              </div>
            </section>
          );
        }

        if (outcome?.kind === "changes") {
          return (
            <section
              key={milestone.id}
              id={`review-${milestone.id}`}
              className="panel pp-review"
              aria-labelledby={headingId}
            >
              <div className="pp-review__head">
                <HexMark tone="todo" size="sm" />
                <h2 className="pp-review__title" id={headingId}>
                  {name}
                </h2>
              </div>
              <div className="pp-review__body">
                <p className="notice notice--ok" role="status">
                  Change request sent.
                </p>
              </div>
            </section>
          );
        }

        const isBusy = busy === milestone.id;
        const isScheduled = scheduled?.id === milestone.id;
        const locked = isBusy || isScheduled || (scheduled !== null && !isScheduled);
        const errorNode = error ? (
          <p className="notice notice--bad" role="alert">
            {error}
          </p>
        ) : null;

        if (changesOpen === milestone.id) {
          const noteId = `review-${milestone.id}-note`;
          return (
            <section
              key={milestone.id}
              id={`review-${milestone.id}`}
              className="panel pp-review"
              aria-labelledby={headingId}
            >
              <div className="pp-review__head">
                <HexMark tone="gold" size="sm" />
                <h2 className="pp-review__title" id={headingId}>
                  {name}
                </h2>
              </div>
              <form
                className="pp-review__body"
                onSubmit={(event) => void sendChanges(milestone, event)}
                aria-busy={isBusy}
              >
                <div className="field">
                  <label htmlFor={noteId}>What should change?</label>
                  <textarea
                    id={noteId}
                    name="note"
                    className="textarea"
                    rows={4}
                    required
                    autoFocus
                    disabled={isBusy}
                    aria-describedby={`${noteId}-help`}
                  />
                  <p className="help" id={`${noteId}-help`}>
                    Destin sees this right away. The milestone goes back to in progress.
                  </p>
                </div>
                {errorNode}
                <div className="pp-review__actions">
                  <button type="submit" className="btn btn--primary btn--sm" disabled={isBusy}>
                    Send changes
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={isBusy}
                    onClick={() => {
                      clearError(milestone.id);
                      setChangesOpen(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          );
        }

        return (
          <section
            key={milestone.id}
            id={`review-${milestone.id}`}
            className="panel pp-review"
            aria-labelledby={headingId}
            aria-busy={isBusy}
          >
            <div className="pp-review__head">
              <HexMark tone="gold" size="sm" />
              <h2 className="pp-review__title" id={headingId}>
                {name} is ready for you
              </h2>
            </div>
            <div className="pp-review__body">
              {milestone.update ? <p className="pp-review__text">{milestone.update}</p> : null}
              {errorNode}
              <div className="pp-review__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={locked}
                  onClick={() => approve(milestone)}
                >
                  Approve milestone
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={locked}
                  onClick={() => {
                    clearError(milestone.id);
                    setChangesOpen(milestone.id);
                  }}
                >
                  Request changes
                </button>
              </div>
            </div>
          </section>
        );
      })}

      <div className="pp-toast-region" aria-live="polite">
        {scheduled ? (
          <div className="pp-toast">
            <p>Milestone approved. Destin will be notified in 8 seconds.</p>
            <button
              type="button"
              className="btn btn--sm pp-toast__undo"
              onClick={() => setScheduled(null)}
            >
              Undo
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
