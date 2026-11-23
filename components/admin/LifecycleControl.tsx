"use client";

import { useActionState } from "react";

import type {
  ClientRelationshipLifecycle,
  SimpleActionState,
} from "@/lib/relationships/types";
import { LIFECYCLE_LABELS, LIFECYCLE_VALUES } from "@/lib/relationships/types";

type LifecycleAction = (
  prevState: SimpleActionState,
  formData: FormData,
) => Promise<SimpleActionState>;

interface LifecycleControlProps {
  action: LifecycleAction;
  current: ClientRelationshipLifecycle;
}

/**
 * Inline lifecycle updater for the relationship detail view. Submitting
 * persists the new state server-side and revalidates the page.
 */
export function LifecycleControl({ action, current }: LifecycleControlProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    lifecycle: current,
  });
  const selectedLifecycle =
    state.status === "error" ? (state.lifecycle ?? current) : current;

  return (
    <form className="ar-inline" action={formAction}>
      <div className="field ar-inline__grow">
        <label htmlFor="lifecycle-select">Stage</label>
        <select
          id="lifecycle-select"
          name="lifecycle"
          className="select"
          key={current}
          defaultValue={selectedLifecycle}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "lifecycle-select-error" : undefined}
        >
          {LIFECYCLE_VALUES.map((value) => (
            <option key={value} value={value}>
              {LIFECYCLE_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      <button className="btn btn--sm btn--secondary ar-inline__btn" type="submit" disabled={isPending}>
        Update
      </button>
      {state.error ? (
        <p className="field-error ar-inline__error" id="lifecycle-select-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
