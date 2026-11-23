"use client";

import { useActionState, type MouseEvent } from "react";

import type { DeleteMilestoneState } from "@/lib/milestones/types";

type DeleteMilestoneAction = (
  prevState: DeleteMilestoneState,
  formData: FormData,
) => Promise<DeleteMilestoneState>;

/**
 * "Delete milestone" in the A12 form footer. Submits the surrounding form to
 * the delete action after the same browser confirm the Notes draft delete
 * uses. The server refuses when the milestone has approval history.
 */
export function DeleteMilestoneButton({
  action,
}: {
  action: DeleteMilestoneAction;
}) {
  const [state, formAction, isPending] = useActionState(action, {});

  function confirmDelete(event: MouseEvent<HTMLButtonElement>) {
    if (
      !window.confirm(
        "Delete this milestone and its deliverables? This cannot be undone.",
      )
    ) {
      event.preventDefault();
    }
  }

  return (
    <span className="aw-archive">
      {state.error ? (
        <span className="field-error" role="alert">
          {state.error}
        </span>
      ) : null}
      <button
        className="btn btn--sm btn--danger"
        type="submit"
        formAction={formAction}
        formNoValidate
        onClick={confirmDelete}
        disabled={isPending}
      >
        {isPending ? "Deleting" : "Delete milestone"}
      </button>
    </span>
  );
}
