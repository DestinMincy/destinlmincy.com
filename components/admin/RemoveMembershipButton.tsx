"use client";

import { useActionState } from "react";

import type { SimpleActionState } from "@/lib/relationships/types";

type RemoveMembershipAction = (
  prevState: SimpleActionState,
) => Promise<SimpleActionState>;

interface RemoveMembershipButtonProps {
  action: RemoveMembershipAction;
  label: string;
}

/**
 * Removes a client user's portal access (an invited person's invitation is
 * revoked too). Reversible by inviting the same email again, so no
 * confirmation step is required.
 */
export function RemoveMembershipButton({
  action,
  label,
}: RemoveMembershipButtonProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
  });

  return (
    <form className="ar-remove" action={formAction}>
      <button
        className="btn btn--sm btn--quiet ar-remove__btn"
        type="submit"
        disabled={isPending}
        aria-label={`Remove ${label}`}
      >
        Remove
      </button>
      {state.error ? (
        <p className="field-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
