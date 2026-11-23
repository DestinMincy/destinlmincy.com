"use client";

import { useActionState } from "react";

import type { ReminderState } from "@/lib/notifications/reminders";
import { nudgeMilestoneAction, sendPaymentReminderAction } from "@/lib/notifications/reminders";

interface ReminderButtonProps {
  /** "payment": Send reminder on an unpaid invoice. "milestone": Nudge on a review. */
  kind: "payment" | "milestone";
  clientRelationshipId: string;
  /** The payment gate id or the milestone id. */
  itemId: string;
  /** Button text from the board: "Send reminder", "Nudge", "Send a nudge". */
  label: string;
  /** A reminder went out less than 24 hours ago (the server enforces it too). */
  resentRecently: boolean;
  variant?: "secondary" | "quiet";
  /** Layout class for the wrapper (the page's own CSS file owns it). */
  className?: string;
}

/**
 * Payment "Send reminder" and milestone "Nudge" (Unit 17 R9): emails the
 * client users, then reads as a disabled "Resent" for 24 hours, the same as
 * the contract Resend.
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
  const action = kind === "payment" ? sendPaymentReminderAction : nudgeMilestoneAction;
  const [state, formAction, isPending] = useActionState<ReminderState, FormData>(
    action.bind(null, clientRelationshipId, itemId),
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
