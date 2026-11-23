"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FormField } from "@/components/admin/FormField";
import type { CreateTemplateFormState } from "@/lib/contracts/types";
import { EMPTY_CREATE_TEMPLATE_VALUES } from "@/lib/contracts/types";

type CreateTemplateAction = (
  prevState: CreateTemplateFormState,
  formData: FormData,
) => Promise<CreateTemplateFormState>;

interface CreateContractTemplateFormProps {
  action: CreateTemplateAction;
  cancelHref: string;
  /** "Start from" choices: each existing template's latest version. */
  startingPoints: { versionId: string; templateName: string; versionNumber: number }[];
}

/**
 * A16: name the template and choose what it starts from, Blank or a copy of
 * an existing template's latest version. The action creates draft v1 and
 * opens the editor.
 */
export function CreateContractTemplateForm({
  action,
  cancelHref,
  startingPoints,
}: CreateContractTemplateFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    values: EMPTY_CREATE_TEMPLATE_VALUES,
    errors: {},
  });

  const values =
    state.status === "idle" ? EMPTY_CREATE_TEMPLATE_VALUES : state.values;

  return (
    <form className="panel ac-formpanel" action={formAction} noValidate>
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <FormField id="name" label="Template name" error={state.errors.name}>
        {(control) => (
          <input
            {...control}
            className="input"
            type="text"
            required
            maxLength={200}
            autoFocus
            defaultValue={values.name}
            placeholder="e.g. Web app build"
          />
        )}
      </FormField>

      <div className="field">
        <label htmlFor="startFrom">Start from</label>
        <select
          id="startFrom"
          name="startFrom"
          className="select"
          // The form resets after each submit; the key re-applies the choice.
          key={values.startFrom}
          defaultValue={values.startFrom}
        >
          <option value="">Blank</option>
          {startingPoints.map((point) => (
            <option key={point.versionId} value={point.versionId}>
              Copy of {point.templateName} v{point.versionNumber}
            </option>
          ))}
        </select>
      </div>

      <div className="ac-actions">
        <button
          className="btn btn--sm btn--primary"
          type="submit"
          disabled={isPending}
        >
          {isPending ? "Creating" : "Create and open editor"}
        </button>
        <Link className="btn btn--sm btn--secondary" href={cancelHref}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
