"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
  /** This page's URL; picking a template or version reloads it with `?template=&version=`. */
  generateHref: string;
  /** Global templates that have a published version. */
  templates: { id: string; name: string }[];
  templateId: string;
  /** The chosen template's published versions, newest first. */
  versions: { id: string; versionNumber: number }[];
  versionId: string;
  /** The chosen version's variables, rendered on the server. */
  variables: TemplateVariable[];
  cancelHref: string;
}

/**
 * A19: template, published version, that version's variables and the signer;
 * the action renders the PDF. Changing either picker reloads the page so the
 * server renders the right variables.
 */
export function GenerateContractForm({
  action,
  generateHref,
  templates,
  templateId,
  versions,
  versionId,
  variables,
  cancelHref,
}: GenerateContractFormProps) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
  });
  const values = state.values;

  function pick(template: string, version?: string) {
    const search = new URLSearchParams({ template });
    if (version) search.set("version", version);
    router.replace(`${generateHref}?${search.toString()}`, { scroll: false });
  }

  return (
    <form className="panel ac-formpanel ac-gen-form" action={formAction} noValidate>
      {state.status === "error" && state.error ? (
        <p className="notice notice--bad" role="alert">
          {state.error}
        </p>
      ) : null}

      <div className="ad-form__row">
        <div className="field">
          <label htmlFor="templateId">Template</label>
          <select
            id="templateId"
            name="templateId"
            className="select"
            defaultValue={templateId}
            onChange={(event) => pick(event.currentTarget.value)}
          >
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="versionId">Version</label>
          <select
            id="versionId"
            name="versionId"
            className="select"
            defaultValue={versionId}
            onChange={(event) => pick(templateId, event.currentTarget.value)}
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
