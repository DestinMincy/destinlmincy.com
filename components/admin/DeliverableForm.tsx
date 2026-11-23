"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FormField } from "@/components/admin/FormField";
import {
  DELIVERABLE_TYPE_LABELS,
  DELIVERABLE_VISIBILITY_LABELS,
} from "@/components/admin/work/pills";
import type {
  DeliverableFormState,
  DeliverableFormValues,
} from "@/lib/milestones/types";
import {
  DELIVERABLE_TYPE_VALUES,
  DELIVERABLE_VISIBILITY_VALUES,
} from "@/lib/milestones/types";

type DeliverableAction = (
  prevState: DeliverableFormState,
  formData: FormData,
) => Promise<DeliverableFormState>;

interface DeliverableFormProps {
  action: DeliverableAction;
  initialValues: DeliverableFormValues;
  cancelHref: string;
  submitLabel: string;
}

export function DeliverableForm({
  action,
  initialValues,
  cancelHref,
  submitLabel,
}: DeliverableFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    values: initialValues,
    errors: {},
  });

  const values = state.status === "idle" ? initialValues : state.values;
  // Remount on a returned error so the selects show the submitted choices.
  const formKey = state.status === "idle" ? "idle" : JSON.stringify(values);

  return (
    <form key={formKey} className="panel aw-form" action={formAction} noValidate>
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <FormField id="label" label="Label" error={state.errors.label}>
        {(control) => (
          <input
            {...control}
            className="input"
            type="text"
            required
            maxLength={200}
            defaultValue={values.label}
            placeholder="e.g. Staging environment link"
          />
        )}
      </FormField>

      <div className="aw-form__row">
        <FormField id="type" label="Type" error={state.errors.type}>
          {(control) => (
            <select {...control} className="select" defaultValue={values.type}>
              {DELIVERABLE_TYPE_VALUES.map((value) => (
                <option key={value} value={value}>
                  {DELIVERABLE_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField
          id="visibility"
          label="Visible to"
          error={state.errors.visibility}
        >
          {(control) => (
            <select
              {...control}
              className="select"
              defaultValue={values.visibility}
            >
              {DELIVERABLE_VISIBILITY_VALUES.map((value) => (
                <option key={value} value={value}>
                  {DELIVERABLE_VISIBILITY_LABELS[value]}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>

      <FormField id="url" label="URL (optional)" error={state.errors.url}>
        {(control) => (
          <input
            {...control}
            className="input"
            type="url"
            maxLength={2000}
            defaultValue={values.url}
            placeholder="https://..."
          />
        )}
      </FormField>

      <div className="hair aw-form__actions">
        <button
          className="btn btn--sm btn--primary"
          type="submit"
          disabled={isPending}
        >
          {isPending ? "Saving" : submitLabel}
        </button>
        <Link className="btn btn--sm btn--secondary" href={cancelHref}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
