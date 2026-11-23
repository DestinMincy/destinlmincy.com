"use client";

import Link from "next/link";
import { useActionState } from "react";

import type {
  GenerateContractState,
  TemplateVariable,
} from "@/lib/contracts/types";

type GenerateContractAction = (
  prevState: GenerateContractState,
  formData: FormData,
) => Promise<GenerateContractState>;

interface GenerateContractFormProps {
  action: GenerateContractAction;
  /** Shown as the fixed template choice until the R5 template picker. */
  templateName: string;
  versions: { id: string; versionNumber: number }[];
  variables: TemplateVariable[];
  cancelHref: string;
}

/** A19: version, contract variables and signer; the action renders the PDF. */
export function GenerateContractForm({
  action,
  templateName,
  versions,
  variables,
  cancelHref,
}: GenerateContractFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
  });
  const values = state.values;

  return (
    <form className="panel ac-formpanel ac-gen-form" action={formAction} noValidate>
      {state.status === "error" && state.error ? (
        <p className="notice notice--bad" role="alert">
          {state.error}
        </p>
      ) : null}

      <div className="ad-form__row">
        <div className="field">
          <label htmlFor="templateName">Template</label>
          <select id="templateName" className="select" disabled defaultValue="current">
            <option value="current">{templateName}</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="versionId">Version</label>
          <select
            id="versionId"
            name="versionId"
            className="select"
            defaultValue={values?.versionId ?? versions[0]?.id}
          >
            {versions.map((version) => (
              <option key={version.id} value={version.id}>
                v{version.versionNumber} (published)
              </option>
            ))}
          </select>
        </div>
      </div>

      {variables.length > 0 ? (
        <fieldset className="ac-fieldset">
          <legend className="sub">Contract variables</legend>
          {variables.map((variable) => (
            <div className="field" key={variable.key}>
              <label htmlFor={`var-${variable.key}`}>
                {variable.label || variable.key}
              </label>
              <input
                id={`var-${variable.key}`}
                name={`var_${variable.key}`}
                className="input"
                type="text"
                required={variable.required}
                defaultValue={values?.fields[variable.key] ?? ""}
              />
            </div>
          ))}
        </fieldset>
      ) : null}

      <div className="field">
        <label htmlFor="signerEmail">Signer email (required)</label>
        <input
          id="signerEmail"
          name="signerEmail"
          className="input"
          type="email"
          required
          placeholder="client@example.com"
          defaultValue={values?.signerEmail ?? ""}
        />
      </div>

      <div className="ac-actions">
        <button
          className="btn btn--sm btn--primary"
          type="submit"
          disabled={isPending}
        >
          {isPending ? "Generating" : "Generate PDF"}
        </button>
        <Link className="btn btn--sm btn--secondary" href={cancelHref}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
