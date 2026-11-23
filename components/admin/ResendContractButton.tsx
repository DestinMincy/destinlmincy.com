"use client";

import { useActionState } from "react";

import type { ResendContractState } from "@/lib/contracts/actions";
import { resendContractAction } from "@/lib/contracts/actions";

interface ResendContractButtonProps {
  clientRelationshipId: string;
  contractId: string;
  /** A reminder went out less than 24 hours ago (the server enforces it too). */
  resentRecently: boolean;
  /** Layout class for the wrapper (the page's own CSS file owns it). */
  className?: string;
}

/**
 * Contract "Resend" (Today A01, contracts A15). Sends the DocuSign envelope
 * again, then reads as a disabled "Resent" for 24 hours.
 */
export function ResendContractButton({
  clientRelationshipId,
  contractId,
  resentRecently,
  className,
}: ResendContractButtonProps) {
  const [state, formAction, isPending] = useActionState<ResendContractState, FormData>(
    resendContractAction.bind(null, clientRelationshipId, contractId),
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
        className="btn btn--sm btn--secondary"
        disabled={isPending}
        aria-busy={isPending}
      >
        Resend
      </button>
      <span aria-live="polite">
        {state.status === "error" && state.message ? (
          <span className="field-error">{state.message}</span>
        ) : null}
      </span>
    </form>
  );
}
