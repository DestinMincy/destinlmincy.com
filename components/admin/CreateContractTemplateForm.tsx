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
}

/** A16: name the template; the action creates an empty draft v1. */
export function CreateContractTemplateForm({
  action,
  cancelHref,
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

      <div className="ac-actions">
        <button
          className="btn btn--sm btn--primary"
          type="submit"
          disabled={isPending}
        >
          {isPending ? "Creating" : "Create template"}
        </button>
        <Link className="btn btn--sm btn--secondary" href={cancelHref}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
