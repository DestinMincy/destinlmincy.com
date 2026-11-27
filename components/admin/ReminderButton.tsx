"use client";

import { useActionState } from "react";

import { resendContractAction } from "@/lib/contracts/actions";
import type { ReminderState } from "@/lib/notifications/reminders";
import { nudgeMilestoneAction, sendPaymentReminderAction } from "@/lib/notifications/reminders";

const ACTIONS = {
  contract: resendContractAction,
  payment: sendPaymentReminderAction,
  milestone: nudgeMilestoneAction,
};

export interface ReminderButtonProps {
  /**
   * "contract": Resend the DocuSign envelope. "payment": Send reminder on an
   * unpaid invoice. "milestone": Nudge on a review.
   */
  kind: keyof typeof ACTIONS;
  clientRelationshipId: string;
  /** The contract id, the payment gate id or the milestone id. */
  itemId: string;
  /** Button text from the board: "Resend", "Send reminder", "Nudge", "Send a nudge". */
  label: string;
  /** A reminder went out less than 24 hours ago (the server enforces it too). */
  resentRecently: boolean;
  variant?: "secondary" | "quiet";
  /** Layout class for the wrapper (the page's own CSS file owns it). */
  className?: string;
}

/**
 * Contract "Resend" (the DocuSign envelope again), payment "Send reminder"
 * and milestone "Nudge" (Unit 17 R9, an email to the client users). Each then
 * reads as a disabled "Resent" for 24 hours.
 */
export function ReminderButton({
  kind,
  clientRelationshipId,
  itemId,
  label,
  resentRecently,
  variant = "secondary",
  className,
}: ReminderButtonProps) {
  const [state, formAction, isPending] = useActionState<ReminderState, FormData>(
    ACTIONS[kind].bind(null, clientRelationshipId, itemId),
    { status: "idle" },
  );

  if (resentRecently || state.status === "success") {
    return (
      <button
        type="button"
        className="btn btn--sm btn--secondary"
        disabled
        aria-disabled="true"
        title="Available again in 24 hours"
      >
        Resent
      </button>
    );
  }

  return (
    <form action={formAction} className={className}>
      <button
        type="submit"
        className={`btn btn--sm btn--${variant}`}
        disabled={isPending}
        aria-busy={isPending}
      >
        {label}
      </button>
      <span aria-live="polite">
        {state.status === "error" && state.message ? (
          <span className="field-error">{state.message}</span>
        ) : null}
      </span>
    </form>
  );
}
